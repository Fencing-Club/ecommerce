import { type Env, shopDomain } from "./shopify"

type Exchange =
  | { status: "denied" | "unavailable" | "invalid" }
  | { status: "ok"; token: string; scopes: Set<string> | null; user: { owner: boolean } | null }

/** The caller was verified by requestShop. Never store the online token or infer staff rights from the app's scopes. */
export async function exchangeStaffToken(
  env: Env,
  { shop, idToken }: { shop: string; idToken: string }
): Promise<Exchange> {
  if (!shopDomain.test(shop) || !idToken.trim()) {
    return { status: "denied" }
  }
  try {
    const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      // Workers supports manual redirects. Reject 3xx below without forwarding the token.
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({
        client_id: env.SHOPIFY_CLIENT_ID,
        client_secret: env.SHOPIFY_CLIENT_SECRET,
        grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
        subject_token: idToken,
        subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
        requested_token_type: "urn:shopify:params:oauth:token-type:online-access-token"
      })
    })
    if (!response.ok) {
      return { status: [400, 401, 403].includes(response.status) ? "denied" : "unavailable" }
    }
    const data: unknown = await response.json()
    if (
      !data ||
      typeof data !== "object" ||
      !("access_token" in data) ||
      typeof data.access_token !== "string" ||
      !data.access_token.trim() ||
      /\s/.test(data.access_token) ||
      "refresh_token" in data
    ) {
      return { status: "invalid" }
    }
    const raw = "associated_user_scope" in data ? data.associated_user_scope : undefined
    const staff = "associated_user" in data ? data.associated_user : undefined
    if (
      (raw !== undefined && typeof raw !== "string") ||
      (staff !== undefined && (!staff || typeof staff !== "object" || Array.isArray(staff)))
    ) {
      return { status: "invalid" }
    }
    const scopes =
      typeof raw === "string"
        ? new Set(
            raw
              .split(",")
              .map((scope) => scope.trim())
              .filter(Boolean)
          )
        : null
    const user =
      staff && typeof staff === "object" ? { owner: "account_owner" in staff && staff.account_owner === true } : null
    return { status: "ok", token: data.access_token, scopes, user }
  } catch {
    return { status: "unavailable" }
  }
}
