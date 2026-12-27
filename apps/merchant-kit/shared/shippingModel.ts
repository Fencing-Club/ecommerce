import type { AdminQuery } from "./adminApi"
import { isRecord } from "./valueGuards"

export type ShippingModel = "profiles" | "markets" | "unknown"

export type ShippingIssue = {
  operation: "model" | "access" | "profiles" | "markets"
  reason: "access" | "incomplete" | "changed" | "transient"
}

export class ShippingReadError extends Error {
  constructor(readonly reason: ShippingIssue["reason"]) {
    super(reason)
  }
}

function denied(value: unknown) {
  if (!isRecord(value)) {
    return false
  }
  const code = isRecord(value.extensions) ? value.extensions.code : value.code
  return (
    code === "ACCESS_DENIED" ||
    code === "UNAUTHORIZED" ||
    value.status === 401 ||
    value.status === 403 ||
    (typeof value.message === "string" &&
      /access denied|permission denied|requires .*access scope|Admin API answered 40[13]\b/i.test(value.message))
  )
}

// Distinguish transport failures from an incomplete payload before decoding connections.
export async function shippingRequest<T>(
  query: AdminQuery,
  document: string,
  variables?: Record<string, unknown>
): Promise<T> {
  let result
  try {
    result = await query<T>(document, { variables })
  } catch (error) {
    throw new ShippingReadError(denied(error) ? "access" : "transient")
  }
  if (result?.errors?.length) {
    throw new ShippingReadError(result.errors.some(denied) ? "access" : "transient")
  }
  if (!result?.data) {
    throw new ShippingReadError("incomplete")
  }
  return result.data
}

export function shippingIssue(operation: ShippingIssue["operation"], reason: ShippingIssue["reason"]): ShippingIssue {
  const issue = { operation, reason }
  console.warn("Rewards shipping", issue)
  return issue
}

export async function shippingRead<T>(operation: ShippingIssue["operation"], read: () => Promise<T>) {
  try {
    return { value: await read(), issue: undefined }
  } catch (error) {
    let reason: ShippingIssue["reason"] = "incomplete"
    if (error instanceof ShippingReadError) {
      reason = error.reason
    } else if (error instanceof FreeShippingChangedError) {
      reason = "changed"
    }
    return { value: undefined, issue: shippingIssue(operation, reason) }
  }
}

export function readShippingModel(query: AdminQuery) {
  return shippingRead("model", async (): Promise<ShippingModel> => {
    const { shop } = await shippingRequest<{ shop: { features: { marketDrivenShipping: boolean } } }>(
      query,
      `#graphql
 query ShippingModel {shop{features{marketDrivenShipping}}}
 `
    )
    const enabled = shop.features.marketDrivenShipping
    if (typeof enabled !== "boolean") {
      throw new ShippingReadError("incomplete")
    }
    return enabled ? "markets" : "profiles"
  })
}

export async function shippingModel(query: AdminQuery): Promise<ShippingModel> {
  return (await readShippingModel(query)).value ?? "unknown"
}

export function marketPermissions(scopes: ReadonlySet<string>) {
  const write = scopes.has("write_markets")
  return { read: write || scopes.has("read_markets"), write }
}

export async function marketAccess(query: AdminQuery) {
  const { currentAppInstallation } = await shippingRequest<{
    currentAppInstallation: { accessScopes: { handle: string }[] }
  }>(
    query,
    `#graphql
 query RewardsMarketAccess{currentAppInstallation{accessScopes{handle}}}
 `
  )
  if (!currentAppInstallation.accessScopes.every((scope) => typeof scope?.handle === "string" && scope.handle)) {
    throw new ShippingReadError("incomplete")
  }
  const scopes = new Set(currentAppInstallation.accessScopes.map((s) => s.handle))
  return marketPermissions(scopes)
}

/** Free shipping's rates were changed in the shipping settings while the page was open. */
export class FreeShippingChangedError extends Error {}

export async function requireProfiles(query: AdminQuery) {
  if ((await shippingModel(query)) !== "profiles") {
    throw new FreeShippingChangedError()
  }
}
export async function requireMarkets(query: AdminQuery) {
  if ((await shippingModel(query)) !== "markets") {
    throw new FreeShippingChangedError()
  }
  const access = await marketAccess(query)
  if (!access.read || !access.write) {
    throw new FreeShippingChangedError()
  }
}
