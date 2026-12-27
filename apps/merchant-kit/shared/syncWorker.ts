/**
 * Connects the shop to the sync Worker with the admin's ID token, which the Worker swaps for the shop's offline token
 * so it can rebuild the storefront copy when Shopify reports a discount change. Throws when the Worker can't be reached
 * or refuses. The embedded admin is served by the Worker, so it passes its own origin, "".
 */
export async function connectSyncWorker(idToken: () => Promise<string | null>, worker: string) {
  if (worker !== "" && (!worker.startsWith("https://") || new URL(worker).origin !== worker)) {
    throw new Error("Expected an HTTPS app origin")
  }
  const token = await idToken()
  if (!token) {
    throw new Error("The admin gave no ID token")
  }
  const response = await fetch(`${worker}/connect`, {
    method: "POST",
    redirect: "error",
    headers: { authorization: `Bearer ${token}` }
  })
  if (!response.ok) {
    throw new Error(`The sync Worker answered ${response.status}`)
  }
}
