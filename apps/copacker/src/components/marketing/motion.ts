import { useEffect, useEffectEvent, useRef, useState } from "react"

// Pictures that move by themselves share this. They start once enough of them is on screen, rest while they're out of
// sight, and stop and start with one button. With reduced motion they never start, and show how they end instead.

// Once a picture is stopped for good, whatever it was waiting for never comes.
const never = new Promise<never>(() => undefined)

export type Motion = ReturnType<typeof createMotion>

export function createMotion(stage: HTMLElement, begin: () => Promise<unknown>) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches
  const moving = new Set<Animation>()
  const ends = new AbortController()
  let held = false
  let seen = false
  let started = false

  // Keeps an animation in step with the picture's pauses, and waits for its end.
  async function track(animation: Animation) {
    if (ends.signal.aborted) {
      animation.cancel()
      return never
    }
    moving.add(animation)
    if (held || !seen) {
      animation.pause()
    }
    await animation.finished.catch(() => undefined)
    moving.delete(animation)
    return ends.signal.aborted ? never : undefined
  }
  const settle = () => {
    for (const animation of moving) {
      if (held || !seen) {
        animation.pause()
      } else {
        animation.play()
      }
    }
  }
  const rest = (milliseconds: number) => track(stage.animate([], { duration: milliseconds }))
  // Calls `draw` with 0 to 1 as the time passes.
  async function over(milliseconds: number, draw: (share: number) => void) {
    const clock = stage.animate([], { duration: milliseconds })
    const step = () => {
      if (ends.signal.aborted) {
        return
      }
      draw(clock.effect?.getComputedTiming().progress ?? 1)
      if (clock.playState !== "finished") {
        requestAnimationFrame(step)
      }
    }
    step()
    await track(clock)
    draw(1)
  }
  // Counts from one number to another, quickly at first.
  const roll = (from: number, to: number, milliseconds: number, write: (value: number) => void) =>
    over(milliseconds, (share) => write(Math.round(from + (to - from) * (1 - (1 - share) ** 3))))

  const watch = new IntersectionObserver(
    (entries) => {
      const entry = entries.at(-1)
      if (!entry) {
        return
      }
      seen = entry.isIntersecting
      if (entry.intersectionRatio > 0.45 && !started && !still) {
        started = true
        void begin()
      }
      settle()
    },
    { threshold: [0, 0.2, 0.46] }
  )
  watch.observe(stage)

  return {
    still,
    track,
    rest,
    over,
    roll,
    // Runs when the picture stops for good.
    signal: ends.signal,
    hold(next: boolean) {
      held = next
      settle()
    },
    stop() {
      ends.abort()
      watch.disconnect()
      for (const animation of moving) {
        animation.cancel()
      }
    }
  }
}

// Runs a picture's motion on the element that gets `ref`, with whether it's held and how to hold it.
export function useMotion<T extends HTMLElement>(start: (stage: T) => Motion) {
  const ref = useRef<T>(null)
  const motion = useRef<Motion | null>(null)
  const [held, setHeld] = useState(false)
  const begin = useEffectEvent(start)
  useEffect(() => {
    if (!ref.current) {
      return
    }
    const running = begin(ref.current)
    motion.current = running
    return () => running.stop()
  }, [])
  const toggle = () => {
    motion.current?.hold(!held)
    setHeld(!held)
  }
  return { ref, held, toggle }
}

// Every part of a picture marked with `data-<name>`, by its value.
export function marked<E extends Element>(stage: Element, name: string, kind: abstract new () => E) {
  const parts = new Map<string, E>()
  for (const part of stage.querySelectorAll(`[data-${name}]`)) {
    if (part instanceof kind) {
      parts.set(part.getAttribute(`data-${name}`) ?? "", part)
    }
  }
  return {
    all: Array.from(parts.values()),
    get(value = "") {
      const part = parts.get(value)
      if (!part) {
        throw new Error(`No part of the picture is marked data-${name}="${value}"`)
      }
      return part
    }
  }
}

// An element's box, measured from its picture's corner.
export function boxIn(stage: Element, element: Element) {
  const origin = stage.getBoundingClientRect()
  const { left, right, top, bottom } = element.getBoundingClientRect()
  return {
    left: left - origin.left,
    right: right - origin.left,
    top: top - origin.top,
    bottom: bottom - origin.top,
    x: (left + right) / 2 - origin.left,
    y: (top + bottom) / 2 - origin.top
  }
}

export const tenth = (value: number) => Math.round(value * 10) / 10

// Sizes a picture's wires to it, so a point on them is the same point on the page.
export function fitWires(stage: Element, wires: SVGElement) {
  const { width, height } = stage.getBoundingClientRect()
  wires.setAttribute("viewBox", `0 0 ${tenth(width)} ${tenth(height)}`)
}

// Where something `share` of the way along a wire sits.
export function onWire(wire: SVGPathElement, share: number) {
  const { x, y } = wire.getPointAtLength(wire.getTotalLength() * share)
  return `translate(${tenth(x)}px, ${tenth(y)}px) translate(-50%, -50%)`
}

// The keyframes that light a wire up along its length, either way.
export function lighting(backward: boolean): Keyframe[] {
  return backward
    ? [
        { strokeDasharray: "0 1", strokeDashoffset: -1, opacity: 1 },
        { strokeDasharray: "1 1", strokeDashoffset: 0, opacity: 1 }
      ]
    : [
        { strokeDasharray: "0 1", opacity: 1 },
        { strokeDasharray: "1 1", opacity: 1 }
      ]
}
