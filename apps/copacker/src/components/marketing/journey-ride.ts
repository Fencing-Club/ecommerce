import { clamp } from "./easing"
import { createTrip } from "./journey-trip"
import type { Place, World } from "./journey-world"

// Moves the journey (./journey) by the page's scroll: which step shows, how full each step's link is, and, once the world
// is there, the world and the tag that follows the order through it.

type Parts = {
  section: HTMLElement
  deck: HTMLElement
  tag: HTMLElement
  links: HTMLElement
  play: HTMLElement
}
type Changes = {
  // The step that's showing, from 0, or -1 for the opening line.
  onStep: (step: number) => void
  onPlaying: (playing: boolean) => void
}
export type Scene = World & { fail: () => void }

// The place the order is at, up to each point on the trip.
const places: [number, Place][] = [
  [0.1, "factory"],
  [0.222, "fit"],
  [0.26, "labels"],
  [0.44, "packing"],
  [0.56, "quay"],
  [0.73, "ship"],
  [0.825, "customs"]
]
// Seconds the play button gives each screen of scroll.
const pace = 6.5 / 0.8
const scrollKeys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"])

export function createRide({ section, deck, tag, links, play }: Parts, { onStep, onPlaying }: Changes) {
  const over = new AbortController()
  const { signal } = over
  const rtl = getComputedStyle(section).direction === "rtl"
  let trip = createTrip(false)
  let scene: Scene | null = null
  let width = 0
  let height = 0
  let slim = false
  let near = false
  let task = 0
  let before = 0
  let clock = 0
  // Where the scroll was a moment ago, so the trip glides after it.
  let at: number | null = null
  let step = -1
  let pin: { x: number; y: number } | null = null
  // Where playing has scrolled the page to, or null while it isn't playing.
  let played: number | null = null

  const top = () => section.getBoundingClientRect().top + scrollY
  // The height of one screen. A phone's window grows as its address bar slides away, but these stay the same.
  const screen = () => (section.offsetHeight - deck.offsetHeight) / trip.length
  const screens = () => (scrollY - top()) / screen()

  const stop = () => {
    if (played !== null) {
      played = null
      onPlaying(false)
    }
  }
  const roll = (seconds: number) => {
    // Someone else moved the page: a link, or the scrollbar.
    if (played === null || Math.abs(scrollY - played) > 4) {
      stop()
      return
    }
    const end = top() + trip.length * screen()
    played = Math.min(end, played + (seconds * screen()) / pace)
    scrollTo({ top: played, behavior: "instant" })
    if (played >= end - 1) {
      stop()
    }
  }

  const mark = (now: number) => {
    // The deck's top corners straighten as it reaches the top of the window.
    section.style.setProperty("--lift", clamp(1 - (now + 0.12) * 8).toFixed(3))
    for (const [i, link] of [...links.children].entries()) {
      if (link instanceof HTMLElement) {
        link.style.setProperty("--done", trip.done(now, i).toFixed(4))
      }
    }
    const next = trip.step(now)
    if (next !== step) {
      step = next
      onStep(next)
    }
  }

  // Keeps the tag on the order, and clear of the words and the edges.
  const follow = (world: World, progress: number, seconds: number) => {
    const place = places.find(([until]) => progress < until)?.[1] ?? "fba"
    const spot = world.locate(place)
    const across = clamp(rtl ? width - spot.x : spot.x, slim ? 40 : width * 0.47, width - (slim ? 190 : 250))
    const x = rtl ? width - across : across
    const y = clamp(spot.y, slim ? 130 : 170, height * (slim ? 0.5 : 0.7))
    const share = 1 - Math.exp(-seconds * 14)
    pin = pin ? { x: pin.x + share * (x - pin.x), y: pin.y + share * (y - pin.y) } : { x, y }
    tag.style.translate = `${pin.x}px ${pin.y}px`
    tag.style.opacity = String(clamp((progress - 0.071) * 85) * clamp((0.9 - progress) * 60))
    // On a phone, the labels being printed need the room.
    tag.toggleAttribute("data-quiet", slim && progress > 0.108 && progress < 0.19)
  }

  const draw = (seconds: number) => {
    if (!scene || at === null) {
      return
    }
    try {
      const progress = trip.at(at)
      scene.frame(progress, clock)
      follow(scene, progress, seconds)
    } catch {
      scene.fail()
      show(null)
    }
  }
  const frame = (now: number) => {
    task = 0
    if (!near) {
      before = 0
      return
    }
    const seconds = before ? clamp((now - before) / 1000, 0, 0.05) : 1 / 60
    before = now
    clock += seconds
    if (played !== null) {
      roll(seconds)
    }
    const goal = clamp(screens(), 0, 20)
    mark(screens())
    at = at === null ? goal : at + (goal - at) * (1 - Math.exp(-seconds * 9))
    if (Math.abs(goal - at) < 0.0004) {
      at = goal
    }
    draw(seconds)
    // The water and the belt never stop, so with the world there, neither does this.
    if (scene || played !== null || at !== goal) {
      task = requestAnimationFrame(frame)
    } else {
      before = 0
    }
  }
  const wake = () => {
    if (near) {
      task ||= requestAnimationFrame(frame)
    }
  }
  const fit = () => {
    width = deck.clientWidth
    height = deck.clientHeight
    slim = width < 861
    trip = createTrip(slim)
    pin = null
    const across = slim ? 0.5 : 0.69
    scene?.resize(width, height, { x: rtl ? 1 - across : across, y: slim ? 0.31 : 0.47 })
    wake()
  }
  function show(next: Scene | null) {
    scene = next
    if (scene) {
      fit()
      at = clamp(screens(), 0, 20)
      draw(0)
      wake()
    } else {
      tag.style.opacity = "0"
    }
  }

  const sizes = new ResizeObserver(fit)
  sizes.observe(deck)
  const seen = new IntersectionObserver(
    (entries) => {
      near = entries.at(-1)?.isIntersecting ?? false
      if (!near) {
        stop()
      }
      wake()
    },
    { rootMargin: "20% 0px" }
  )
  seen.observe(section)
  addEventListener("scroll", wake, { passive: true, signal })
  addEventListener("wheel", stop, { passive: true, signal })
  addEventListener("touchmove", stop, { passive: true, signal })
  addEventListener(
    "keydown",
    ({ key }) => {
      if (scrollKeys.has(key) || !play.contains(document.activeElement)) {
        stop()
      }
    },
    { signal }
  )

  return {
    // Hands over the world, or takes it away.
    show,
    // Goes to a step.
    jump(to: number) {
      stop()
      scrollTo({ top: top() + trip.to(to) * screen(), behavior: "smooth" })
    },
    // Plays the whole trip by scrolling the page, from the top when it's already at the end.
    toggle() {
      if (played !== null) {
        stop()
        return
      }
      if (screens() >= trip.length - 0.1) {
        scrollTo({ top: top() + 1, behavior: "instant" })
      }
      played = scrollY
      onPlaying(true)
      wake()
    },
    stop() {
      over.abort()
      sizes.disconnect()
      seen.disconnect()
      cancelAnimationFrame(task)
      near = false
      scene = null
      stop()
      if (step !== -1) {
        onStep(-1)
      }
    }
  }
}
