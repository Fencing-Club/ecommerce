import { type AdminQuery, assertNoUserErrors, request } from "../../shared/adminApi"
import { localDate, type Vacation, vacationMetafield, vacationPhase, isIsoDate } from "../../shared/vacation"
import { draftErrors, endedToday, readDraft, vacationOf } from "../../shared/vacationDraft"
import {
  checkoutRuleHandle,
  shipDatesHandle,
  type Installed,
  type VacationState,
  vacationState
} from "../../shared/vacationState"
import { adminQuery, type Env } from "./shopify"
import { exchangeStaffToken } from "./staffSession"
import { vacationEmailPage } from "./vacation"

type UserErrors = { userErrors: { message: string; code?: string }[] }

const setMetafieldsMutation = `#graphql
  mutation SetVacation($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        code
        message
      }
    }
  }
`

const deleteMetafieldsMutation = `#graphql
  mutation DeleteVacation($metafields: [MetafieldIdentifierInput!]!) {
    metafieldsDelete(metafields: $metafields) {
      userErrors {
        message
      }
    }
  }
`

const createShipDatesMutation = `#graphql
  mutation CreateShipDates($deliveryCustomization: DeliveryCustomizationInput!) {
    deliveryCustomizationCreate(deliveryCustomization: $deliveryCustomization) {
      userErrors {
        message
      }
    }
  }
`

const enableShipDatesMutation = `#graphql
  mutation EnableShipDates($id: ID!, $deliveryCustomization: DeliveryCustomizationInput!) {
    deliveryCustomizationUpdate(id: $id, deliveryCustomization: $deliveryCustomization) {
      userErrors {
        message
      }
    }
  }
`

const createCheckoutRuleMutation = `#graphql
  mutation CreateCheckoutRule($validation: ValidationCreateInput!) {
    validationCreate(validation: $validation) {
      userErrors {
        message
      }
    }
  }
`

const enableCheckoutRuleMutation = `#graphql
  mutation EnableCheckoutRule($id: ID!, $validation: ValidationUpdateInput!) {
    validationUpdate(id: $id, validation: $validation) {
      userErrors {
        message
      }
    }
  }
`

async function ensureFunction(query: AdminQuery, settings: VacationState, vacation: Vacation) {
  if (vacation.orders === "keep") {
    if (!settings.shipDates) {
      const created = await request<{ deliveryCustomizationCreate: UserErrors }>(query, createShipDatesMutation, {
        deliveryCustomization: { functionHandle: shipDatesHandle, title: "Vacation ship dates", enabled: true }
      })
      assertNoUserErrors(created.deliveryCustomizationCreate.userErrors)
    } else if (!settings.shipDates.enabled) {
      await enableShipDates(query, settings.shipDates)
    }
  } else if (!settings.checkoutRule) {
    const created = await request<{ validationCreate: UserErrors }>(query, createCheckoutRuleMutation, {
      validation: { functionHandle: checkoutRuleHandle, title: "Vacation checkout rule", enable: true }
    })
    assertNoUserErrors(created.validationCreate.userErrors)
  } else if (!settings.checkoutRule.enabled) {
    await enableCheckoutRule(query, settings.checkoutRule)
  }
}

/** Switches checkout's ship dates back on after staff switched them off. */
async function enableShipDates(query: AdminQuery, shipDates: NonNullable<Installed>) {
  const enabled = await request<{ deliveryCustomizationUpdate: UserErrors }>(query, enableShipDatesMutation, {
    id: shipDates.id,
    deliveryCustomization: { enabled: true }
  })
  assertNoUserErrors(enabled.deliveryCustomizationUpdate.userErrors)
}

/** Switches the checkout rule back on after staff switched it off. */
async function enableCheckoutRule(query: AdminQuery, checkoutRule: NonNullable<Installed>) {
  const enabled = await request<{ validationUpdate: UserErrors }>(query, enableCheckoutRuleMutation, {
    id: checkoutRule.id,
    validation: { enable: true }
  })
  assertNoUserErrors(enabled.validationUpdate.userErrors)
}

const problem = (error: string, status: number) => Response.json({ error }, { status })
const conflict = () => problem("changed", 409)
const invalid = () => problem("invalid", 422)
const forbidden = () => problem("forbidden", 403)

/** Use only this staff member's permissions. Never persist the online token or substitute the shop token. */
async function staffSession(env: Env, shop: string, idToken: string) {
  const session = await exchangeStaffToken(env, { shop, idToken })
  if (session.status === "unavailable") {
    throw new Error("Token exchange unavailable")
  }
  if (session.status !== "ok") {
    return null
  }
  const scopes = [...(session.scopes ?? [])]
  return {
    query: adminQuery(shop, session.token),
    scopes,
    orders: scopes.includes("read_orders") || scopes.includes("write_orders")
  }
}

async function publish(query: AdminQuery, state: VacationState, next: Vacation | null) {
  const ownerId = state.shopId
  if (!next) {
    const result = await request<{ metafieldsDelete: UserErrors }>(query, deleteMetafieldsMutation, {
      metafields: [{ ownerId, ...vacationMetafield }]
    })
    assertNoUserErrors(result.metafieldsDelete.userErrors)
  } else {
    const result = await request<{ metafieldsSet: UserErrors }>(query, setMetafieldsMutation, {
      metafields: [
        { ownerId, ...vacationMetafield, type: "json", value: JSON.stringify(next), compareDigest: state.digest }
      ]
    })
    if (result.metafieldsSet.userErrors.some((e) => e.code === "STALE_OBJECT" || e.code === "INVALID_COMPARE_DIGEST")) {
      return conflict()
    }
    assertNoUserErrors(result.metafieldsSet.userErrors)
  }
  return Response.json({ saved: true })
}

/** Re-read before every attempt. Prepare the function before publishing dates. Never re-enable a rule just to end a vacation. */
async function changeVacation(
  query: AdminQuery,
  shop: string,
  input: Record<string, unknown>,
  scopes: string[],
  now = new Date()
) {
  const state = await vacationState(query)
  if (state.domain !== shop) {
    return forbidden()
  }
  if (state.digest !== input.digest || state.timeZone !== input.timeZone) {
    return conflict()
  }
  const today = localDate(now, state.timeZone)
  if (input.today !== today) {
    return conflict()
  }
  const previous = state.vacation
  const permitted = (orders: Vacation["orders"]) =>
    scopes.includes(orders === "pause" ? "write_validations" : "write_delivery_customizations")
  if (previous && previous.endsOn >= today && !permitted(previous.orders)) {
    return forbidden()
  }
  const phase = previous ? vacationPhase(previous, today) : null
  if (input.action === "cancel" || input.action === "end") {
    if (!previous || phase === "over" || (input.action === "end") !== (phase === "away")) {
      return conflict()
    }
    return publish(query, state, phase === "away" ? endedToday(previous, today) : null)
  }
  const draft = readDraft(input.draft)
  if (input.action !== "save" || !draft) {
    return invalid()
  }
  const savedStart = phase === "away" ? previous?.startsOn : undefined
  if (Object.keys(draftErrors(draft, { today, savedStart, storeFacts: state.storeFacts })).length) {
    return invalid()
  }
  const next = vacationOf(draft, state.timeZone)
  if (!next) {
    return invalid()
  }
  if (next.orders === "pause" && input.confirmPause !== true) {
    return invalid()
  }
  if (!permitted(next.orders)) {
    return forbidden()
  }
  await ensureFunction(query, state, next)
  return publish(query, state, next)
}

export async function vacationRoute(
  request: Request,
  env: Env,
  caller: { shop: string; idToken: string },
  section: string | undefined
) {
  const { shop, idToken } = caller
  const history = section === "emails" && request.method === "GET"
  if (!history && !(section === "schedule" && request.method === "PUT")) {
    return new Response(null, { status: 404 })
  }
  const url = new URL(request.url)
  const startsOn = url.searchParams.get("startsOn")
  const page = Number(url.searchParams.get("page") ?? 1)
  if (history && (!isIsoDate(startsOn) || !Number.isSafeInteger(page) || page <= 0 || page > 1000000)) {
    return problem("invalid-page", 400)
  }
  try {
    const session = await staffSession(env, shop, idToken)
    if (!session) {
      return forbidden()
    }
    if (history && startsOn) {
      if (!session.orders) {
        return forbidden()
      }
      return Response.json(await vacationEmailPage(env, shop, startsOn, page), {
        headers: { "Cache-Control": "no-store" }
      })
    }
    const body: unknown = await request.json().catch(() => null)
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return invalid()
    }
    return await changeVacation(session.query, shop, Object.fromEntries(Object.entries(body)), session.scopes)
  } catch (error) {
    if (
      error instanceof Error &&
      /access denied|not authorized|forbidden|permission|answered 403/i.test(error.message)
    ) {
      return forbidden()
    }
    console.error("Vacation request failed", shop, section)
    return problem("unavailable", 503)
  }
}
