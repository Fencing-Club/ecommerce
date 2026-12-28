import { useDocumentVisibility, useInViewport, useReducedMotion } from "@mantine/hooks"
import { useEffect, useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { focusLine, heading } from "./site-styles"

// How long each line stays.
const turnTime = 5000

// How wide a line sets, in Latin letters: Chinese characters are about twice as wide.
const width = (line: string) => Array.from(line).reduce((sum, char) => sum + (char > "\u2E80" ? 1.9 : 1), 0)
// The longest line the type is sized for. A language whose lines run longer sets them smaller, so they still fit on one.
const room = 17

// How long each word waits before it moves. The words after the first follow a moment behind it.
const waits = { here: ["0.28s", "0.36s"], leaving: ["0s", "0.05s"], away: ["0s", "0s"] } as const

function Line({ words, state }: { words: string; state: keyof typeof waits }) {
  return (
    <span className="col-start-1 row-start-1">
      {words.split(" ").map((word, index) => (
        // The words of a line are fixed, and one can come up twice.
        <span key={index}>
          {index > 0 && " "}
          <span
            className={cn(
              "inline-block",
              state === "away" && "translate-y-[1.15em] opacity-0",
              state === "here" && "[transition:translate_.8s_var(--out)_var(--wait),opacity_.35s_var(--wait)]",
              state === "leaving" &&
                "-translate-y-[1.15em] opacity-0 [transition:translate_.45s_cubic-bezier(.5,0,.8,.4)_var(--wait),opacity_.26s_calc(var(--wait)+.06s)]"
            )}
            style={{ "--wait": waits[state][index ? 1 : 0] }}
          >
            {word}
          </span>
        </span>
      ))}
    </span>
  )
}

// The page's headline. Its first line takes turns through what Copacker does while the ending stays. It waits while it's
// out of view, under the mouse or paused with the button the keyboard finds above it. Screen readers get the first turn
// as the heading, and reduced motion holds it there.
export function Headline({ id, turns, end }: { id: string; turns: string[]; end: string }) {
  const t = useTranslations("marketing.hero")
  const [{ at, last }, setTurn] = useState({ at: 0, last: -1 })
  const [held, setHeld] = useState(false)
  const [pointed, setPointed] = useState(false)
  const { ref, inViewport } = useInViewport<HTMLHeadingElement>()
  const showing = useDocumentVisibility() === "visible"
  const still = useReducedMotion()
  const count = turns.length
  const running = count > 1 && inViewport && showing && !still && !held && !pointed
  useEffect(() => {
    if (!running) {
      return
    }
    const timer = setInterval(() => setTurn((now) => ({ at: (now.at + 1) % count, last: now.at })), turnTime)
    return () => clearInterval(timer)
  }, [running, count])
  const shown = still ? 0 : at
  const stateOf = (index: number) => {
    if (index === shown) {
      return "here"
    }
    return index === last ? "leaving" : "away"
  }
  const fit = Math.max(0.6, Math.min(1, room / Math.max(...[...turns, end].map(width))))
  return (
    <div className="relative">
      <h1
        id={id}
        ref={ref}
        onPointerEnter={(event) => setPointed(event.pointerType === "mouse")}
        onPointerLeave={() => setPointed(false)}
        style={{ "--fit": fit }}
        className={cn(
          heading,
          "text-[calc(clamp(40px,4.65vw,67px)*var(--fit))] leading-none tracking-[-0.05em] text-nowrap max-[861px]:text-[calc(min(10.7vw,60px)*var(--fit))]"
        )}
      >
        <span className="sr-only">
          {turns[0]} {end}
        </span>
        <span
          aria-hidden
          // The lines slip out of sight at the top and bottom edges, which stand clear of the letters' own height, so the
          // mask that fades them there waits for the first turn: drawing one is among the slowest parts of a first view.
          // Urdu's letters stand taller and reach further, so there the box does too.
          className={cn(
            "-mx-[0.1em] -mt-[0.16em] -mb-[0.18em] grid px-[0.1em] pt-[0.16em] pb-[0.22em] urdu:-mx-[0.4em] urdu:-mt-[0.6em] urdu:-mb-[0.62em] urdu:px-[0.4em] urdu:pt-[0.6em] urdu:pb-[0.66em]",
            last >= 0 && "[mask-image:linear-gradient(transparent,#000_0.16em,#000_calc(100%-0.12em),transparent)]"
          )}
        >
          {turns.map((words, index) => (
            <Line key={words} words={words} state={stateOf(index)} />
          ))}
        </span>
        <span
          aria-hidden
          // Slanted letters are a Latin and Cyrillic habit. Chinese and Hindi keep the other typeface, upright.
          className="block font-[Georgia,serif] text-[1.08em] leading-[1.04] font-normal tracking-[-0.035em] italic urdu:font-[inherit] [&:lang(hi)]:leading-[1.25] [&:lang(hi)]:not-italic [&:lang(zh)]:not-italic urdu:leading-[1.6] urdu:tracking-normal urdu:not-italic"
        >
          {end}
        </span>
      </h1>
      {count > 1 && (
        <button
          type="button"
          onClick={() => setHeld(!held)}
          className={cn(
            "pointer-events-none absolute start-0 bottom-[calc(100%+14px)] rounded-[10px] bg-(--ink) px-3.5 py-[9px] text-[15px] leading-[1.4] font-medium text-white opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100 motion-reduce:hidden",
            focusLine
          )}
        >
          {held ? t("play") : t("pause")}
        </button>
      )}
    </div>
  )
}
