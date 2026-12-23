// Asks ElevenLabs. The key comes from ELEVENLABS_API_KEY in .env.
export const request = async (path: string, body?: object) => {
  const key = process.env.ELEVENLABS_API_KEY
  if (!key) {
    throw new Error("Set ELEVENLABS_API_KEY in apps/video/.env")
  }
  const form = body instanceof FormData
  const response = await fetch(`https://api.elevenlabs.io${path}`, {
    method: body ? "POST" : "GET",
    headers: form ? { "xi-api-key": key } : { "xi-api-key": key, "content-type": "application/json" },
    body: form ? body : body && JSON.stringify(body)
  })
  if (!response.ok) {
    throw new Error(`ElevenLabs answered ${response.status} to ${path}: ${await response.text()}`)
  }
  return response
}
