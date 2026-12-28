import { useEffect, useEffectEvent, useRef, useState } from "react"

// Puts a 3D scene in the canvas that gets `ref`. Its code is fetched once the page has settled and the canvas is within
// `margin` of the screen. `scene` is there once it's ready to draw; `plain` says the browser can't draw it, so the page
// shows a picture instead. A phone can drop a canvas's drawing context to free memory: the scene is built again when
// the browser gives it back.
export function useScene<Scene extends { dispose: () => void }>(
  load: (canvas: HTMLCanvasElement, signal: AbortSignal, fail: () => void) => Promise<Scene>,
  { margin, enabled = true }: { margin: string; enabled?: boolean }
) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [scene, setScene] = useState<Scene | null>(null)
  const [plain, setPlain] = useState(false)
  const begin = useEffectEvent(load)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !enabled) {
      return
    }
    const over = new AbortController()
    const { signal } = over
    let made: Scene | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    const drop = () => {
      made?.dispose()
      made = null
      setScene(null)
    }
    const fail = () => {
      drop()
      setPlain(true)
    }
    const build = async (again: boolean) => {
      try {
        await document.fonts.ready
        signal.throwIfAborted()
        const built = await begin(canvas, signal, fail)
        if (signal.aborted) {
          built.dispose()
          return
        }
        made = built
        setScene(() => built)
        setPlain(false)
      } catch {
        if (signal.aborted) {
          return
        }
        // A browser that won't make the context, as while its GPU process restarts, gets one more try a moment later.
        if (again) {
          retry = setTimeout(() => void build(false), 1000)
        } else {
          fail()
        }
      }
    }
    const near = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          near.disconnect()
          void build(true)
        }
      },
      { rootMargin: margin }
    )
    // A part of the page the browser isn't drawing yet (Below, in ./parts) hides what's in it from the observer.
    const settled = () => near.observe(canvas.closest("[data-below]") ?? canvas)
    if (document.readyState === "complete") {
      settled()
    } else {
      addEventListener("load", settled, { once: true, signal })
    }
    const lost = (event: Event) => {
      // Says we'd like it back.
      event.preventDefault()
      fail()
    }
    canvas.addEventListener("webglcontextlost", lost, { signal })
    canvas.addEventListener("webglcontextrestored", () => void build(false), { signal })
    return () => {
      over.abort()
      near.disconnect()
      clearTimeout(retry)
      drop()
    }
  }, [enabled, margin])

  return { ref, scene, plain }
}
