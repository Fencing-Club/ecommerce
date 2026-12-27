/** Bound decoded input before parsing it, including compressed and chunked responses with no size header. */
export const pageBytes = 3_000_000
export const sitemapBytes = 8_000_000
export const storefrontTimeout = 15_000

/** Incomplete input cannot establish that an issue disappeared or a store is safe to publish. */
export async function readDocument(response: Response, limit = pageBytes): Promise<string | undefined> {
  const body = response.body
  if (!body) {
    return
  }
  const length = response.headers.get("content-length")
  if (response.status !== 200 || response.headers.has("content-range") || Number(length) > limit) {
    await body.cancel().catch(() => undefined)
    return
  }
  const reader = body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let text = ""
  let remaining = limit
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        // Only an unencoded response declares the byte count of this decoded stream.
        if (length !== null && !response.headers.has("content-encoding") && Number(length) !== limit - remaining) {
          return
        }
        const result = text + decoder.decode()
        return result.trim() ? result : undefined
      }
      remaining -= value.byteLength
      if (remaining < 0) {
        break
      }
      text += decoder.decode(value, { stream: true })
    }
  } catch {
    // A stream error can include a private URL or response data. Do not forward it.
  } finally {
    reader.releaseLock()
  }
  await body.cancel().catch(() => undefined)
  return
}
