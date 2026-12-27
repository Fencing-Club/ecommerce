import { useEffect, useRef, useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { useDemo } from "./demo"
import { Chip } from "./parts"
import { cta } from "./site-styles"
import { Item } from "./stock-sync"
import { useDir } from "./use-dir"

// Why that date: stock, pace and lead time on one line. The chart runs 60 days from August 23. Stock starts at 2,000
// and falls 40 a day; the 1,200 units ordered on day 10 land on day 40.
const days = 60
const ordered = 10
const landed = 40
const gone = 50
const pace = 40
const stockOn = (day: number) => 2000 - pace * day + (day < landed ? 0 : 1200)
// A count's height on the 200 the chart is drawn at.
const y = (units: number) => 200 - (units / 2000) * 180
const share = (day: number) => `${(day / days) * 100}%`

export function RestockPlan() {
  const t = useTranslations("marketing.plan")
  const { day: date, number, units } = useDemo()
  const dir = useDir()
  const chart = useRef<HTMLDivElement>(null)
  const [pointed, setPointed] = useState<number | null>(null)
  const on = (day: number) => date(8, 23 + day)
  // In a sentence, a date stays on one line.
  const whole = (day: number) => on(day).replaceAll(" ", "\u00A0")

  // The line draws itself once half of the chart is on screen. Until this runs it's already drawn, for anyone without
  // JavaScript, and with reduced motion it stays that way.
  useEffect(() => {
    const element = chart.current
    if (!element || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return
    }
    element.dataset.waiting = ""
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          watch.disconnect()
          delete element.dataset.waiting
        }
      },
      { threshold: 0.5 }
    )
    watch.observe(element)
    return () => watch.disconnect()
  }, [])

  // What comes in once the line is drawn, and what comes in as it passes.
  const after =
    "transition-opacity delay-1500 duration-400 group-data-waiting/chart:opacity-0 group-data-waiting/chart:transition-none"
  const along = cn(after, "delay-500")
  const note = "absolute w-max text-[15px] leading-tight font-medium"
  // Stands on the line's two marks, and grows upward where its words need a second line.
  const mark = "mb-[11px] translate-x-3.5 max-[861px]:mb-[9px] max-[861px]:translate-x-2"
  const stats = [
    [t("available"), units(1600)],
    [t("dailySales"), units(pace)],
    [t("leadTime"), t("days", { count: landed - ordered })],
    [t("orderBy"), on(ordered)]
  ] as const
  return (
    <div className="rounded-2xl bg-white p-5 text-base max-[861px]:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Item className="min-w-0 flex-1 basis-37" />
        <Chip tone="good">{t("synced")}</Chip>
      </div>
      <dl className="mt-[18px] grid grid-cols-[repeat(4,auto)] justify-between gap-3 max-[861px]:grid-cols-2">
        {stats.map(([name, value]) => (
          <div key={name}>
            <dt className="text-[15px] text-(--soft)">{name}</dt>
            <dd className="text-[18px] leading-[1.3] font-medium tracking-[-0.02em] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div
        ref={chart}
        dir="ltr"
        className="group/chart pt-12 pr-[26px] pb-10 pl-[34px] max-[861px]:pr-3 max-[861px]:pb-11 max-[861px]:pl-8"
      >
        <div
          className="relative h-[210px]"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            setPointed(Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * days))
          }}
          onPointerLeave={() => setPointed(null)}
        >
          <svg
            viewBox="0 0 60 200"
            preserveAspectRatio="none"
            role="img"
            aria-label={t("chart", {
              pace: number(pace),
              start: number(stockOn(0)),
              startDate: on(0),
              low: number(stockOn(landed - 1e-9)),
              landDate: on(landed),
              count: number(1200),
              orderDate: on(ordered),
              high: number(stockOn(landed)),
              outDate: on(gone)
            })}
            className="size-full overflow-visible fill-none [&_path]:[vector-effect:non-scaling-stroke]"
          >
            <path d="M10 0H40V200H10z" className="fill-[#f3f5f6]" />
            <path d={`M0 ${y(2000)}H60M0 ${y(1000)}H60M0 200H60`} className="stroke-(--mid) stroke-1" />
            <path
              d={`M0 ${y(2000)}L40 ${y(400)}V${y(1600)}L60 ${y(800)}V200H0z`}
              className={cn("fill-(--ink) opacity-5", after)}
            />
            <path
              d={`M40 ${y(400)}L50 200`}
              className={cn("stroke-[#b93c17] stroke-2 [stroke-dasharray:5_5]", after)}
            />
            <path
              pathLength={100}
              d={`M0 ${y(2000)}L40 ${y(400)}V${y(1600)}L60 ${y(800)}`}
              strokeLinejoin="round"
              className="stroke-(--ink) stroke-[2.5px] [stroke-dasharray:100_0] [transition:stroke-dasharray_2s_cubic-bezier(.5,0,.3,1)] group-data-waiting/chart:[stroke-dasharray:0_100] group-data-waiting/chart:[transition:none]"
            />
          </svg>
          {[2000, 1000, 0].map((count) => (
            <span
              key={count}
              style={{ top: `${y(count) / 2}%` }}
              className="absolute right-[calc(100%+12px)] -translate-y-1/2 text-[15px] whitespace-nowrap text-(--soft)"
            >
              {count ? t("thousands", { count: count / 1000 }) : number(0)}
            </span>
          ))}
          {[ordered, landed].map((day) => (
            <span
              key={day}
              style={{ left: share(day), top: `${y(1600) / 2}%` }}
              className={cn("absolute -m-[7px] size-3.5 rounded-full bg-(--orange) shadow-[0_0_0_3px_#fff]", after)}
            />
          ))}
          <p
            dir={dir}
            style={{ left: share(ordered), bottom: `${100 - y(1600) / 2}%` }}
            className={cn(note, mark, "max-w-[calc(50%-14px)]", along)}
          >
            {t("orderByDate", { date: whole(ordered) })}
          </p>
          <p
            dir={dir}
            style={{ left: share(landed), bottom: `${100 - y(1600) / 2}%` }}
            className={cn(note, mark, "max-w-[calc(33%+16px)]", after)}
          >
            {t("arriving", { count: 1200 })}
          </p>
          <p
            dir={dir}
            style={{ left: share((ordered + landed) / 2) }}
            className={cn(
              note,
              "bottom-2.5 -translate-x-1/2 text-center font-normal text-balance text-(--soft) max-[351px]:max-w-[calc(50%-8px)]",
              along
            )}
          >
            {t("leadTimeDays", { count: landed - ordered })}
          </p>
          <p
            dir={dir}
            className={cn(
              note,
              "top-[calc(100%+42px)] left-0 max-w-[calc(100%+34px)] font-normal text-[#a3340f] max-[861px]:-left-[22px]",
              after
            )}
          >
            <span
              aria-hidden
              className="me-2 inline-block w-[22px] border-t-2 border-dashed border-[#b93c17] align-[5px]"
            />
            {t("runsOut", { date: whole(gone) })}
          </p>
          {pointed !== null && (
            <span
              aria-hidden
              style={{ left: share(pointed) }}
              className="pointer-events-none absolute inset-y-0 w-px bg-[#84888e]"
            >
              <span
                dir={dir}
                className="absolute bottom-[calc(100%+4px)] left-1/2 -translate-x-1/2 rounded-[9px] bg-(--ink) px-[11px] py-1.5 text-[15px] font-medium whitespace-nowrap text-white"
              >
                {t("reading", { date: on(pointed), units: units(stockOn(pointed)) })}
              </span>
            </span>
          )}
        </div>
        <ol aria-hidden className="relative mt-3 h-6 text-[14.5px] text-(--soft)">
          {[0, 10, 20, 30, 40, 50, 60].map((day) => (
            <li
              key={day}
              style={{ left: share(day) }}
              className="absolute -translate-x-1/2 whitespace-nowrap max-[861px]:last:-translate-x-[80%] max-[861px]:even:hidden max-[381px]:last:hidden"
            >
              {on(day)}
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-3.5 flex items-center justify-between gap-4 rounded-xl bg-(--steel) py-3.5 ps-4 pe-3.5 max-[861px]:flex-col max-[861px]:items-stretch">
        <p>
          <span className="block text-[17px] leading-tight font-medium tracking-[-0.015em]">
            {t("next", { units: units(1200), date: whole(ordered) })}
          </span>
          <span className="text-[15px] text-(--soft)">
            {t("arrives", { date: whole(landed), count: gone - landed })}
          </span>
        </p>
        <span aria-hidden className={cn(cta, "min-h-[42px] cursor-default px-4 hover:bg-(--ink)")}>
          {t("create")}
        </span>
      </div>
    </div>
  )
}
