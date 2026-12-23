import { useMediaQuery } from "@mantine/hooks"
import { ChevronDown } from "lucide-react"
import { useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { useDemo } from "./demo"
import { Chip, Say } from "./parts"
import { amountFor, breakdown, type Channel, type Cost, costCount, type CostGroup, costGroups } from "./profit-data"
import { block, focusLine } from "./site-styles"
import { ChannelMark, channelNames } from "./store-marks"

const channels: Channel[] = ["all", "amazon", "shopify", "ebay"]
type GroupKey = CostGroup["key"]

const row =
  "relative grid min-h-12 w-full text-base grid-cols-[168px_minmax(0,1fr)_84px_18px] items-center gap-3.5 py-1.5 pe-3.5 text-start max-[1081px]:pe-0 max-[861px]:grid-cols-[minmax(0,1fr)_auto_18px] max-[861px]:gap-x-2 max-[861px]:gap-y-1.5 max-[861px]:py-[9px]"

// Where a cost sits in the month's sales: how far in it starts, and how wide it is.
function Bar({ from, share, className }: { from: number; share: number; className: string }) {
  return (
    <span
      aria-hidden
      className="relative h-[30px] rounded-md bg-(--mid) group-hover/cost:bg-[#dbe0e3] group-aria-expanded/cost:bg-(--steel) max-[861px]:col-span-full max-[861px]:row-start-2 max-[861px]:h-3.5 max-[861px]:rounded-sm"
    >
      <span
        style={{ "--from": `${from * 100}%`, "--share": `${share * 100}%` }}
        className={cn(
          "absolute inset-y-0 start-(--from) w-(--share) min-w-[3px] rounded-[inherit] duration-600 ease-(--out) [transition-property:inset-inline-start,width,background-color] motion-reduce:transition-none",
          share === 0 && "opacity-0",
          className
        )}
      />
    </span>
  )
}

function Part({ cost, channel, name }: { cost: Cost; channel: Channel; name: string }) {
  return (
    <li className="flex min-h-[45px] items-center gap-3 leading-[1.3] motion-safe:animate-in motion-safe:duration-500 motion-safe:ease-(--out) motion-safe:fade-in motion-safe:slide-in-from-bottom-1.5">
      {cost.from && <ChannelMark channel={cost.from} />}
      <span className="min-w-0 wrap-break-word">
        {/* The mark's name, unless the cost's own already starts with it. */}
        {cost.from && !name.startsWith(channelNames[cost.from]) && (
          <span className="sr-only">{channelNames[cost.from]}: </span>
        )}
        {name}
      </span>
      <span className="ms-auto whitespace-nowrap tabular-nums">
        <Amount cost={amountFor(cost, channel)} />
      </span>
    </li>
  )
}

// A cost as it reads on the page: taken off, or given back. The sign stays in front of the figure in Urdu too.
function Amount({ cost }: { cost: number }) {
  const { money } = useDemo()
  if (cost === 0) {
    return money(0)
  }
  return <bdi dir="ltr">{cost > 0 ? `−${money(cost)}` : `+${money(-cost)}`}</bdi>
}

// What's left of a month's sales, one cost at a time. Every cost opens to show what's in it: beside the bars where
// there's room, and under its own bar where there isn't.
export function ProfitBreakdown() {
  const t = useTranslations("marketing.profit")
  const { money, percent, number } = useDemo()
  const [channel, setChannel] = useState<Channel>("all")
  // The open cost. Until someone picks one, that's the fees where there's room beside the bars, and none elsewhere.
  const [picked, setPicked] = useState<GroupKey | "none">()
  const beside = useMediaQuery("(min-width: 1081px)", true)
  const { sales, groups, profit } = breakdown(channel)
  const open = picked === undefined || (beside && picked === "none") ? beside && "fees" : picked
  const name = (key: Channel) => (key === "all" ? t("allChannels") : channelNames[key])
  return (
    <div className="relative min-h-[636px] rounded-(--r) bg-(--steel) py-(--edge) ps-(--edge) pe-[calc(40%+var(--edge))] [--edge:clamp(20px,2.6vw,36px)] max-[1081px]:min-h-0 max-[1081px]:pe-(--edge)">
      <fieldset className="w-max max-w-full max-[861px]:w-full">
        <legend className="sr-only">{t("channel")}</legend>
        <div className="flex rounded-[13px] bg-(--mid) p-1">
          {channels.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === channel}
              onClick={() => setChannel(key)}
              className={cn(
                "min-h-[38px] rounded-[10px] px-[15px] text-[15.5px] font-medium whitespace-nowrap aria-pressed:bg-white aria-pressed:shadow-[0_1px_2px_rgb(23_24_26/0.16)] max-[861px]:flex-auto max-[861px]:px-[7px] max-[861px]:text-[14.5px] max-[351px]:px-1 max-[351px]:text-[13px]",
                focusLine
              )}
            >
              {name(key)}
            </button>
          ))}
        </div>
      </fieldset>
      <output className="mt-6 mb-3.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[56px] leading-none font-medium tracking-[-0.045em] tabular-nums">{money(profit)}</span>
        <span className="text-(--soft)">{t("period")}</span>
        <Chip tone="good">{t("margin", { share: percent(Math.round((profit / sales) * 100)) })}</Chip>
      </output>
      <ul className="*:-me-(--edge) max-[1081px]:*:me-0">
        <li>
          <p className={row}>
            <span>{t("sales")}</span>
            <Bar from={0} share={1} className="bg-(--ink)" />
            <span className="text-end font-medium tabular-nums">{money(sales)}</span>
          </p>
        </li>
        {costGroups.map(({ key, costs }, index) => {
          const { amount: cost, left } = groups[index] ?? { amount: 0, left: 0 }
          const shown = costs.filter((part: Cost) => amountFor(part, channel) !== 0)
          const expanded = open === key
          return (
            <li key={key}>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`profit-${key}`}
                onClick={() => setPicked(expanded ? "none" : key)}
                className={cn(
                  row,
                  "group/cost rounded-s-xl before:absolute before:inset-y-0 before:-start-3.5 before:end-0 before:rounded-s-xl hover:before:bg-(--mid) aria-expanded:before:bg-white max-[1081px]:rounded-xl max-[1081px]:before:-inset-x-3 max-[1081px]:before:rounded-xl max-[1081px]:aria-expanded:before:rounded-b-none",
                  focusLine
                )}
              >
                <span className="relative group-aria-expanded/cost:font-medium">{t(`groups.${key}`)}</span>
                <Bar
                  from={left / sales}
                  share={cost / sales}
                  className="bg-[#a9b0b6] group-aria-expanded/cost:bg-(--ink)"
                />
                <span className="relative text-end font-medium tabular-nums">
                  <Amount cost={cost} />
                </span>
                <ChevronDown
                  aria-hidden
                  strokeWidth={1.75}
                  className="relative size-[18px] text-(--soft) min-[1081px]:-rotate-90 min-[1081px]:rtl:rotate-90 max-[1081px]:group-aria-expanded/cost:rotate-180"
                />
              </button>
              <div
                id={`profit-${key}`}
                hidden={!expanded}
                className="absolute inset-y-1.5 end-1.5 w-[calc(40%-6px)] overflow-hidden rounded-[19px] bg-white px-(--edge) py-[calc(var(--edge)-6px)] max-[1081px]:static max-[1081px]:-mx-3 max-[1081px]:mb-2 max-[1081px]:w-auto max-[1081px]:rounded-t-none max-[1081px]:rounded-b-xl max-[1081px]:px-3 max-[1081px]:pt-0 max-[1081px]:pb-2.5"
              >
                <p className="flex items-baseline justify-between pb-3.5 text-[22px] tracking-[-0.025em] max-[1081px]:hidden">
                  <span className="font-medium">{t(`groups.${key}`)}</span>
                  <span className="tabular-nums">
                    <Amount cost={cost} />
                  </span>
                </p>
                {shown.length > 0 ? (
                  <ul>
                    {shown.map((part) => (
                      <Part
                        key={`${"from" in part ? part.from : ""}-${part.key}`}
                        cost={part}
                        channel={channel}
                        name={t(`costs.${part.key}`)}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="text-(--soft)">{t("none", { store: name(channel) })}</p>
                )}
              </div>
            </li>
          )
        })}
        <li>
          <p className={row}>
            <span className="font-medium">{t("grossProfit")}</span>
            <Bar from={0} share={profit / sales} className="bg-(--orange)" />
            <span className="text-end font-medium tabular-nums">{money(profit)}</span>
          </p>
        </li>
      </ul>
      <p className="mt-3.5 text-base text-(--soft)">{t("sources", { count: number(costCount) })}</p>
    </div>
  )
}

export function Reporting() {
  const t = useTranslations("marketing")
  return (
    <section id="reporting" aria-labelledby="reporting-title" className={block}>
      <Say
        id="reporting"
        topic={t("topics.reporting")}
        title={t("profit.title")}
        text={[t("profit.text"), t("profit.more")]}
        className="mb-[clamp(28px,3vw,44px)]"
      />
      <ProfitBreakdown />
    </section>
  )
}
