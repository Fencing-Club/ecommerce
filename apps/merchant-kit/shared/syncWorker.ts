/** The sync Worker, which keeps the storefront copy in step when offers change outside the app. See docs/sync-worker.md. */
export const syncWorkerUrl = "https://merchant-kit-sync.hoa-preview.workers.dev"

/**
 * Connects the shop to the sync Worker with the admin's ID token, which the Worker swaps for the shop's offline token
 * so it can rebuild the storefront copy when Shopify reports a discount change. Throws when the Worker can't be reached
 * or refuses. The embedded admin is served by the Worker, so it passes its own origin, "".
 */
export async function connectSyncWorker(idToken: () => Promise<string | null>, worker = syncWorkerUrl) {
  const token = await idToken()
  if (!token) {
    throw new Error("The admin gave no ID token")
  }
  const response = await fetch(`${worker}/connect`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` }
  })
  if (!response.ok) {
    throw new Error(`The sync Worker answered ${response.status}`)
  }
}
