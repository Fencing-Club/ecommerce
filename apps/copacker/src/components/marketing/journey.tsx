import { useReducedMotion } from "@mantine/hooks"
import { useEffect, useRef, useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { orderNumber } from "./demo"
import { createRide } from "./journey-ride"
import { useJourneySteps } from "./journey-steps"
import { Chip, PauseGlyph, PlayGlyph, Ticks } from "./parts"
import { focusLine, heading } from "./site-styles"
import { useScene } from "./use-scene"

// PO-1048's trip from the factory to Amazon, drawn live (./journey-world). The section is tall and its deck stays put
// while the page scrolls, which moves the trip along: the words and the order's card on one side, the world on the
// other, and the six steps as links along the bottom. Without WebGL the deck shows a picture for each step. With reduced
// motion nothing is pinned: the steps are a list, each with its picture.

const sections = { sellers: "tracking", suppliers: "orders" } as const

// The world fades into the ground behind the words. It's --fog that colors it: gray, or orange at sea.
const fog = cn(
  "absolute inset-0 z-1 transition-opacity duration-600 [--across:90deg] rtl:[--across:270deg]",
  "bg-[linear-gradient(var(--across),rgb(var(--fog))_0%,rgb(var(--fog)/0.95)_24%,rgb(var(--fog)/0.62)_40%,rgb(var(--fog)/0)_58%),linear-gradient(0deg,rgb(var(--fog))_0%,rgb(var(--fog)/0.85)_11%,rgb(var(--fog)/0)_32%),linear-gradient(180deg,rgb(var(--fog)/0.8)_0%,rgb(var(--fog)/0)_17%)]",
  "max-[861px]:bg-[linear-gradient(0deg,rgb(var(--fog))_0%,rgb(var(--fog))_45%,rgb(var(--fog)/0.9)_54%,rgb(var(--fog)/0)_72%),linear-gradient(180deg,rgb(var(--fog)/0.8)_0%,rgb(var(--fog)/0)_15%)]"
)

// On a short phone, a small iPhone in Safari for one, a step's words reach up over the world, so they bring their own fog.
const wordsFog =
  "absolute -start-5 -top-12 -z-1 hidden h-svh w-screen bg-[linear-gradient(rgb(var(--fog)/0),rgb(var(--fog)/0.94)_52px)] motion-safe:max-[861px]:[@media(max-height:640px)]:block"

// The opening line and each step lie on top of each other, and the one that's on shows.
const words =
  "group/words motion-safe:pointer-events-none motion-safe:absolute motion-safe:inset-0 motion-safe:flex motion-safe:flex-col motion-safe:justify-center motion-safe:px-(--pad) motion-safe:pt-[84px] motion-safe:pb-32 motion-safe:max-[861px]:justify-end motion-safe:max-[861px]:px-5 motion-safe:max-[861px]:pt-16 motion-safe:max-[861px]:pb-[98px]"
const reveal =
  "motion-safe:translate-y-6 motion-safe:opacity-0 motion-safe:[transition:opacity_0.18s,translate_0.4s_var(--out)] motion-safe:group-data-on/words:translate-y-0 motion-safe:group-data-on/words:opacity-100 motion-safe:group-data-on/words:[transition:opacity_0.4s_0.18s,translate_0.7s_0.18s_var(--out)]"
const paragraph =
  "mt-[18px] w-[min(36vw,27em)] text-[clamp(18px,1.35vw,20px)] leading-[1.45] text-pretty text-(--soft) max-[861px]:mt-3 max-[861px]:w-auto max-[861px]:text-[18px] max-[861px]:leading-[1.38] motion-reduce:w-auto motion-reduce:max-w-[34em]"

export function Journey({ audience }: { audience: "sellers" | "suppliers" }) {
  const t = useTranslations("marketing.journey")
  const steps = useJourneySteps(audience)
  const topic = useTranslations("marketing.topics")(audience === "sellers" ? "orderTracking" : "buyerOrders")
  const still = useReducedMotion()
  const [step, setStep] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const {
    ref: canvas,
    scene,
    plain
  } = useScene(
    async (element, signal, fail) => {
      const { createWorld } = await import("./journey-world")
      const world = await createWorld(element, { purchaseOrder: t("purchaseOrder"), customs: t("customsSign") }, signal)
      return { ...world, fail }
    },
    { margin: "200% 0px", enabled: !still }
  )
  const section = useRef<HTMLElement>(null)
  const deck = useRef<HTMLDivElement>(null)
  const tag = useRef<HTMLParagraphElement>(null)
  const links = useRef<HTMLElement>(null)
  const play = useRef<HTMLButtonElement>(null)
  const ride = useRef<ReturnType<typeof createRide>>(null)

  useEffect(() => {
    if (still || !section.current || !deck.current || !tag.current || !links.current || !play.current) {
      return
    }
    const made = createRide(
      {
        section: section.current,
        deck: deck.current,
        tag: tag.current,
        links: links.current,
        play: play.current
      },
      { onStep: setStep, onPlaying: setPlaying }
    )
    ride.current = made
    return () => {
      made.stop()
      ride.current = null
    }
  }, [still])

  useEffect(() => {
    ride.current?.show(scene)
    return () => ride.current?.show(null)
  }, [scene])

  const id = sections[audience]
  const atSea = steps[step]?.key === "ship"
  const text = audience === "suppliers" ? [t("suppliers.text"), t("suppliers.more")] : [t("sellers.text")]
  const Glyph = playing ? PauseGlyph : PlayGlyph
  return (
    <section
      ref={section}
      id={id}
      data-below=""
      aria-labelledby={`${id}-title`}
      data-scene={still ? "still" : "live"}
      data-tone={atSea ? "light" : undefined}
      // With its height set, the browser can leave what's in it for when it comes near.
      className="relative z-2 mt-(--space) motion-safe:[content-visibility:auto] motion-safe:h-[710svh] motion-safe:scroll-mt-[-1px] motion-safe:max-[861px]:h-[700svh] motion-reduce:scroll-mt-20"
    >
      <div
        ref={deck}
        className={cn(
          "text-(--ink) motion-safe:sticky motion-safe:top-0 motion-safe:h-svh motion-safe:min-h-[580px] motion-safe:overflow-hidden motion-safe:max-[861px]:min-h-[540px] motion-safe:rounded-t-[calc(var(--r)*var(--lift,1))] motion-safe:transition-[background-color] motion-safe:duration-600 motion-reduce:relative motion-reduce:mx-(--gap) motion-reduce:rounded-(--r) motion-reduce:px-(--inset) motion-reduce:py-[clamp(28px,5vw,72px)]",
          atSea ? "bg-(--orange) [--focus:white]" : "bg-[#e9ecee]"
        )}
      >
        <div
          aria-hidden
          className={cn(
            "absolute inset-0 isolate transition-opacity duration-800 motion-reduce:hidden",
            !scene && !plain && "opacity-0"
          )}
        >
          <canvas ref={canvas} className="size-full" />
          {plain &&
            steps.map(({ key }, index) => (
              <img
                key={key}
                src={`/marketing/journey/${index + 1}.webp`}
                alt=""
                className={cn(
                  // The order is on the right of each picture. Read from the right, it moves across to clear the words. A
                  // phone shows that side alone, above them.
                  "absolute inset-0 size-full object-cover transition-opacity duration-500 max-[861px]:h-[56%] max-[861px]:object-[92%_50%] min-[861px]:rtl:-translate-x-[38%]",
                  Math.max(0, step) !== index && "opacity-0"
                )}
              />
            ))}
          <div className={cn(fog, "[--fog:233_236_238]", atSea && "opacity-0")} />
          <div className={cn(fog, "[--fog:236_84_48]", !atSea && "opacity-0")} />
        </div>
        <p
          ref={tag}
          aria-hidden
          className="group/tag pointer-events-none absolute top-0 left-0 opacity-0 motion-reduce:hidden"
        >
          <span
            className={cn(
              "absolute -top-[9px] -left-[9px] size-[18px] rounded-full border-3 border-white before:absolute before:-inset-4 before:animate-beacon before:rounded-full before:border-2 before:border-(--ink)",
              atSea ? "bg-(--ink)" : "bg-(--orange)"
            )}
          />
          <span className="absolute start-5 -top-[58px] rounded-[11px] bg-(--ink) px-3.5 py-[9px] text-base leading-[1.2] font-medium whitespace-nowrap text-white transition-opacity duration-250 group-data-quiet/tag:opacity-0 max-[861px]:start-3.5 max-[861px]:-top-[50px] max-[861px]:px-3 max-[861px]:py-2 max-[861px]:text-[15px]">
            {steps[Math.max(0, step)]?.tag}
          </span>
        </p>
        <div data-on={step < 0 ? "" : undefined} className={cn(words, "motion-reduce:pb-10")}>
          <p className={cn("mb-3 text-base font-medium text-(--soft)", reveal)}>{topic}</p>
          <h2
            id={`${id}-title`}
            className={cn(
              heading,
              "max-w-[9.4em] text-[min(4.9vw,9.4vh,76px)] leading-[1.02] max-[861px]:text-[min(10.4vw,6.4vh)]",
              reveal
            )}
          >
            {t(`${audience}.title`)}
          </h2>
          {text.map((part, index) => (
            <p key={part} className={cn(paragraph, index ? "mt-3" : "max-[861px]:mt-[18px]", reveal)}>
              {part}
            </p>
          ))}
        </div>
        <ol className="motion-reduce:grid motion-reduce:grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] motion-reduce:gap-x-6 motion-reduce:gap-y-11">
          {steps.map(({ key, title, text: says, status, rows }, index) => (
            <li
              key={key}
              id={`${id}-${key}`}
              data-on={step === index ? "" : undefined}
              className={cn(words, "motion-reduce:flex motion-reduce:flex-col")}
            >
              <img
                src={`/marketing/journey/${index + 1}.webp`}
                width={1600}
                height={900}
                alt=""
                loading="lazy"
                className="mb-5 hidden aspect-video w-full rounded-2xl object-cover motion-reduce:block"
              />
              <h3
                className={cn(
                  "relative isolate max-w-[10em] text-[min(3.6vw,7vh,58px)] leading-[1.02] font-medium tracking-[-0.045em] text-balance motion-safe:max-[861px]:text-[min(8.4vw,4.8vh)] motion-reduce:text-[34px] urdu:leading-[1.6] urdu:tracking-normal",
                  key === "ship" && "motion-safe:text-white",
                  reveal
                )}
              >
                {title}
                <span
                  aria-hidden
                  className={cn(wordsFog, key === "ship" ? "[--fog:236_84_48]" : "[--fog:233_236_238]")}
                />
              </h3>
              <p
                className={cn(
                  paragraph,
                  "motion-reduce:pb-5 motion-reduce:text-[17px] motion-reduce:leading-normal motion-reduce:max-[861px]:text-[17px] motion-reduce:max-[861px]:leading-normal",
                  key === "ship"
                    ? "motion-safe:text-[24px] motion-safe:leading-[1.34] motion-safe:font-medium motion-safe:tracking-[-0.02em] motion-safe:text-white motion-safe:max-[861px]:text-[24px] motion-safe:max-[861px]:leading-[1.34]"
                    : "motion-safe:max-[861px]:[@media(max-height:740px)]:text-base",
                  reveal
                )}
              >
                {says}
              </p>
              <div
                className={cn(
                  "mt-[clamp(20px,3.4vh,34px)] w-[min(30vw,420px)] min-w-[330px] rounded-2xl bg-white px-5 pt-[18px] pb-5 text-base shadow-[0_2px_6px_rgb(23_24_26/0.07),0_34px_60px_-20px_rgb(23_24_26/0.34)]",
                  "motion-safe:max-[861px]:mt-[18px] max-[861px]:w-full max-[861px]:min-w-0 max-[861px]:px-4 max-[861px]:pt-3.5 max-[861px]:pb-4 motion-safe:max-[861px]:[@media(max-height:740px)]:mt-3 max-[861px]:[@media(max-height:740px)]:px-3.5 max-[861px]:[@media(max-height:740px)]:py-3 max-[861px]:[@media(max-height:740px)]:text-[15px]",
                  "motion-reduce:mt-auto motion-reduce:w-full",
                  reveal,
                  "motion-safe:group-data-on/words:[transition:opacity_0.5s_0.3s,translate_0.9s_0.3s_var(--out)]"
                )}
              >
                <p className="mb-3.5 flex items-center justify-between gap-3 max-[861px]:mb-2.5 max-[861px]:[@media(max-height:740px)]:mb-1.5">
                  <span className="text-[20px] font-medium tracking-[-0.035em] max-[861px]:text-[19px]">
                    {orderNumber}
                  </span>
                  <Chip className="px-3 py-[5px]">{status}</Chip>
                </p>
                <Ticks
                  rows={rows}
                  className="max-[861px]:gap-1.5 max-[861px]:[@media(max-height:740px)]:gap-px"
                  tickClassName="motion-safe:scale-0 motion-safe:group-data-on/words:scale-100 motion-safe:group-data-on/words:[transition:scale_0.45s_var(--out)_calc(0.4s+var(--row)*0.15s)]"
                />
              </div>
            </li>
          ))}
        </ol>
        <div className="absolute inset-x-(--pad) bottom-[clamp(16px,3vh,28px)] flex gap-1.5 max-[861px]:inset-x-2.5 max-[861px]:bottom-3.5 max-[861px]:gap-1 motion-reduce:hidden">
          <button
            ref={play}
            type="button"
            aria-label={playing ? t("pause") : t("play")}
            onClick={() => ride.current?.toggle()}
            className={cn(
              "grid w-15 flex-none cursor-pointer place-items-center rounded-[13px] transition-colors duration-400 max-[861px]:w-14 max-[861px]:rounded-xl",
              atSea ? "bg-white text-(--ink)" : "bg-(--ink) text-white",
              focusLine
            )}
          >
            <Glyph className="w-[22px]" />
          </button>
          <nav
            ref={links}
            aria-label={t("milestones")}
            className="grid flex-1 grid-cols-6 gap-1.5 max-[861px]:grid-cols-[repeat(6,auto)] max-[861px]:gap-1"
          >
            {steps.map(({ key, name, date }, index) => {
              const current = step === index
              return (
                <a
                  key={key}
                  href={`#${id}-${key}`}
                  aria-current={current ? "step" : undefined}
                  onClick={(event) => {
                    event.preventDefault()
                    ride.current?.jump(index)
                  }}
                  className={cn(
                    "relative min-h-15 overflow-hidden rounded-[13px] px-[15px] pt-[9px] leading-tight transition-colors duration-300 after:absolute after:inset-x-0 after:bottom-0 after:h-[5px] after:origin-left after:scale-x-(--done,0) after:transition-[background-color] max-[861px]:grid max-[861px]:min-h-14 max-[861px]:place-items-center max-[861px]:rounded-xl max-[861px]:px-0 max-[861px]:pt-0 max-[861px]:pb-[5px] rtl:after:origin-right",
                    atSea && !current
                      ? "bg-[#bf3c18] text-white after:bg-white hover:bg-[#ad3413]"
                      : "bg-white after:bg-(--orange) hover:bg-[#f8f9f9]",
                    !atSea && current && "bg-(--ink) text-white hover:bg-(--ink)",
                    focusLine
                  )}
                >
                  <span className="block text-[16.5px] font-medium tracking-[-0.02em] max-[861px]:text-[12.5px] max-[861px]:tracking-[-0.03em]">
                    {name}
                  </span>{" "}
                  <span
                    className={cn(
                      "text-[15px] transition-colors duration-300 max-[861px]:hidden",
                      atSea && !current && "text-white",
                      !atSea && current && "text-[#d3d6da]",
                      atSea === current && "text-(--soft)"
                    )}
                  >
                    {date}
                  </span>
                </a>
              )
            })}
          </nav>
        </div>
      </div>
    </section>
  )
}
