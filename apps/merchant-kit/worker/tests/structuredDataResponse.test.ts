import { expect, it, vi } from "vitest"
import { readDocument } from "../src/structuredDataResponse"

const bytes = (value: string) => new TextEncoder().encode(value)

it("accepts an exact byte limit and split UTF-8, even with a compressed transfer size", async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes("é").slice(0, 1))
      controller.enqueue(bytes("é").slice(1))
      controller.close()
    }
  })
  const response = new Response(stream, { headers: { "content-encoding": "gzip", "content-length": "1" } })
  expect(await readDocument(response, 2)).toBe("é")
})

it("cancels a chunked response at the byte budget instead of parsing its prefix", async () => {
  const cancel = vi.fn<() => void>()
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes("ok"))
      controller.enqueue(bytes("é"))
    },
    cancel
  })
  expect(await readDocument(new Response(stream), 3)).toBeUndefined()
  expect(cancel).toHaveBeenCalledOnce()
})

it("rejects missing, empty, partial, oversized and malformed responses", async () => {
  for (const response of [
    new Response(null),
    new Response("   "),
    new Response("ok", { headers: { "content-range": "bytes 0-1/8" } }),
    new Response("ok", { headers: { "content-length": "9" } }),
    new Response(bytes("é").slice(0, 1))
  ]) {
    expect(await readDocument(response, 8)).toBeUndefined()
  }
})
