import { Warehouse } from "lucide-react"
import { useRef, useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { people, useDemo } from "./demo"
import { useMotion } from "./motion"
import { Chip, HoldButton, Say } from "./parts"
import { block } from "./site-styles"
import { type Carrier, carriers, delivered, playSplit, totalCartons } from "./split-motion"
import { useDir } from "./use-dir"

// The order that splits: who carries each part of it, and the warehouses that part goes to with how many cartons.
const splitOrder = "PO-1056"
const routes: Record<Carrier, { code?: string; stops: { key: Stop; cartons: number; code?: string }[] }> = {
  agl: { code: "AGL", stops: [{ key: "awd", cartons: 75, code: "AWD" }] },
  forwarder: {
    stops: [
      { key: "fba", cartons: 25, code: "FBA" },
      { key: "own", cartons: 25 }
    ]
  },
  supplier: { stops: [{ key: "gwd", cartons: 25, code: "GWD" }] }
}
type Stop = "awd" | "fba" | "own" | "gwd"
const allStops = carriers.flatMap((carrier) => routes[carrier].stops.map((stop) => ({ ...stop, carrier })))
// Each carrier's color.
const fill: Record<Carrier, string> = {
  agl: "fill-[#c9401a]",
  forwarder: "fill-(--ink)",
  supplier: "fill-[#5d666d]"
}
const tones = { packed: "calm", transit: "new", received: "good" } as const

// Amazon's name for a program, on a tile, so a scan of the picture finds each one.
function Code({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-grid h-11 w-[66px] place-items-center rounded-xl bg-(--steel) text-[21px] leading-none font-semibold tracking-[-0.02em] max-[1241px]:w-[60px] max-[1241px]:text-[19px] max-[1101px]:w-[66px] max-[1101px]:text-[21px] max-[761px]:h-[38px] max-[761px]:w-[58px] max-[761px]:rounded-[10px] max-[761px]:text-[19px]",
        className
      )}
    >
      {children}
    </span>
  )
}

// One order on the left, who carries it in the middle, and where it lands on the right.
export function SplitMap() {
  const t = useTranslations("marketing.split")
  const { number, cartons } = useDemo()
  const dir = useDir()
  const count = useRef<HTMLSpanElement>(null)
  const [state, setState] = useState(delivered)
  const { ref, held, toggle } = useMotion<HTMLElement>((stage) =>
    playSplit(stage, {
      write: (value) => {
        if (count.current) {
          count.current.textContent = number(value)
        }
      },
      change: setState
    })
  )
  return (
    <figure
      ref={ref}
      aria-label={t("label", { number: splitOrder })}
      dir="ltr"
      className="relative grid grid-cols-[208px_minmax(0,1fr)] items-center rounded-(--r) bg-(--steel) p-9 leading-[1.3] [--unit:2.4px] max-[1241px]:grid-cols-[156px_minmax(0,1fr)] max-[1241px]:p-6 max-[1101px]:grid-cols-[minmax(0,1fr)] max-[1101px]:[--unit:0.52px] max-[761px]:mx-[calc(var(--pad)*-1)] max-[761px]:rounded-none max-[761px]:px-(--pad) max-[761px]:py-5 max-[761px]:[--unit:0.4px]"
    >
      <svg aria-hidden className="absolute inset-0 size-full">
        {allStops.map(({ key }) => (
          <path key={key} data-lane={key} className="fill-[#dfe4e7]" />
        ))}
        {allStops.map(({ key, carrier }) => (
          <path key={key} data-fill={key} className={fill[carrier]} />
        ))}
      </svg>
      <div
        data-whole=""
        className="relative z-1 flex h-[calc(150*var(--unit))] flex-col justify-between rounded-l-[20px] bg-white p-[22px] whitespace-nowrap max-[1241px]:p-4 max-[1101px]:h-auto max-[1101px]:flex-row max-[1101px]:items-end max-[1101px]:gap-4 max-[1101px]:rounded-[18px_18px_18px_0] max-[1101px]:whitespace-normal max-[1101px]:p-[18px] max-[1101px]:pr-21 max-[761px]:pr-[60px] max-[351px]:flex-col max-[351px]:items-start"
      >
        <p dir={dir}>
          <small className="block text-[15px] leading-[1.35] text-(--soft)">{t("order")}</small>
          <span className="mt-0.5 block text-[24px] font-medium tracking-[-0.03em]">{splitOrder}</span>
        </p>
        <p dir={dir} className="max-[1101px]:text-end max-[351px]:text-start">
          <span
            ref={count}
            className="block text-[72px] leading-none font-medium tracking-[-0.055em] tabular-nums max-[1241px]:text-[60px] max-[1101px]:text-[44px] max-[761px]:text-[38px]"
          >
            {number(totalCartons)}
          </span>
          <span className="mt-1.5 block max-[1101px]:mt-0.5">{t(`note.${state.note}`)}</span>
        </p>
      </div>
      <ul className="relative z-1 grid gap-3 max-[1101px]:gap-[26px] max-[1101px]:pt-7 max-[1101px]:pl-[calc(150*var(--unit)+24px)] max-[761px]:pl-[calc(150*var(--unit)+18px)]">
        {carriers.map((carrier) => {
          const { code, stops } = routes[carrier]
          return (
            <li
              key={carrier}
              data-via={carrier}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,472px)] items-center max-[1241px]:grid-cols-[minmax(0,1fr)_minmax(0,420px)] max-[1101px]:grid-cols-[minmax(0,1fr)] max-[1101px]:gap-2.5"
            >
              <p
                data-by={carrier}
                dir={dir}
                className={cn(
                  "w-[232px] max-w-[calc(100%-72px)] justify-self-center transition-colors duration-250 max-[1241px]:w-[206px] max-[1101px]:w-auto max-[1101px]:max-w-none max-[1101px]:justify-self-start",
                  state.covered[carrier] && "text-white max-[1101px]:text-(--ink)",
                  code &&
                    "max-[1101px]:grid max-[1101px]:grid-cols-[auto_minmax(0,1fr)] max-[1101px]:gap-x-3.5 max-[761px]:gap-x-3 max-[351px]:grid-cols-[minmax(0,1fr)]"
                )}
              >
                {code && (
                  <Code className="mb-3 grid bg-white text-(--ink) max-[1101px]:row-span-2 max-[1101px]:mb-0 max-[351px]:row-auto max-[351px]:mb-2">
                    {code}
                  </Code>
                )}
                <span className="block text-[21px] font-medium tracking-[-0.025em] max-[1241px]:text-[18px]">
                  {t(`carriers.${carrier}.name`)}
                </span>
                <small
                  className={cn(
                    "block text-[15px] leading-[1.35] text-(--soft) transition-colors duration-250",
                    state.covered[carrier] && "text-white max-[1101px]:text-(--soft)"
                  )}
                >
                  {carrier === "agl" && "Amazon Global Logistics"}
                  {carrier === "forwarder" && people.forwarder}
                  {carrier === "supplier" && t("carriers.supplier.detail")}
                </small>
              </p>
              <ul className="grid gap-3">
                {stops.map(({ key, cartons: share, code: program }) => (
                  <li
                    key={key}
                    data-stop={key}
                    data-cartons={share}
                    className={cn(
                      "grid min-h-26 grid-cols-[66px_minmax(0,1fr)_auto] items-center gap-x-3.5 rounded-2xl bg-white px-[18px] py-3.5 max-[1241px]:grid-cols-[60px_minmax(0,1fr)_auto] max-[1241px]:gap-x-3 max-[1241px]:px-3.5 max-[1101px]:min-h-[92px] max-[1101px]:grid-cols-[66px_minmax(0,1fr)_auto] max-[1101px]:gap-x-4 max-[1101px]:px-[18px] max-[761px]:grid-cols-[auto_minmax(0,1fr)] max-[761px]:gap-x-3 max-[761px]:gap-y-2.5 max-[761px]:px-4 max-[351px]:px-3",
                      key === "awd" && "min-h-[calc(75*var(--unit))] rounded-[0_20px_20px_0] max-[1101px]:rounded-2xl"
                    )}
                  >
                    <Code>{program ?? <Warehouse aria-hidden className="size-[23px]" strokeWidth={1.75} />}</Code>
                    <p dir={dir} className="max-[761px]:col-span-full max-[761px]:row-start-2">
                      <span className="block text-[18px] font-medium tracking-[-0.02em] max-[1241px]:text-[17px] max-[1101px]:text-[18px]">
                        {t(`stops.${key}.name`)}
                      </span>
                      <small className="mt-0.5 block text-[15px] leading-[1.35] text-balance text-(--soft)">
                        {key === "awd" && "Amazon Warehousing and Distribution"}
                        {key === "fba" && "Fulfillment by Amazon"}
                        {key === "gwd" && "Global Warehousing and Distribution"}
                        {key === "own" && t("stops.own.detail")}
                      </small>
                    </p>
                    <p className="grid justify-items-end gap-[7px] max-[761px]:contents">
                      <span
                        dir={dir}
                        className={cn(
                          "text-[20px] font-medium tracking-[-0.03em] whitespace-nowrap max-[1241px]:text-[18px] max-[1101px]:text-[20px] max-[761px]:col-span-full",
                          key === "awd" && "text-[26px]"
                        )}
                      >
                        {cartons(share)}
                      </span>
                      <Chip
                        dir={dir}
                        tone={tones[state.legs[carrier]]}
                        className="transition-colors duration-300 max-[761px]:col-start-2 max-[761px]:row-start-1 max-[761px]:justify-self-end"
                      >
                        {t(`legs.${state.legs[carrier]}`)}
                      </Chip>
                    </p>
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ul>
      <HoldButton
        held={held}
        onToggle={toggle}
        className="absolute bottom-3.5 left-3.5 z-2 max-[1101px]:top-[30px] max-[1101px]:right-[30px] max-[1101px]:bottom-auto max-[1101px]:left-auto max-[761px]:top-6 max-[761px]:right-[calc(var(--pad)+4px)]"
      />
    </figure>
  )
}

export function SplitShipments() {
  const t = useTranslations("marketing")
  return (
    <section id="split" aria-labelledby="split-title" className={block}>
      <Say
        id="split"
        topic={t("topics.splitShipments")}
        title={t("split.title")}
        text={[t("split.text")]}
        className="mb-[clamp(28px,3vw,44px)]"
      />
      <SplitMap />
    </section>
  )
}
