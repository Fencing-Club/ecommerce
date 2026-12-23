import { Check, PackageCheck } from "lucide-react"
import { useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { orderNumberInText, productName, useDemo } from "./demo"
import { useMotion } from "./motion"
import { HoldButton, PackedMark } from "./parts"
import { type Change, channels, places, playStock, restingState, restingStock } from "./stock-motion"
import { ChannelLogo, ChannelMark, channelNames } from "./store-marks"
import { useDir } from "./use-dir"

const wire = "fill-none stroke-2"

// The product a picture is about, by its photo and name.
export function Item({ className }: { className?: string }) {
  const t = useTranslations("marketing.demo")
  return (
    <p className={cn("flex items-center gap-3 text-start", className)}>
      <img
        src="/marketing/ridge.webp"
        width={328}
        height={400}
        alt=""
        loading="lazy"
        className="h-[54px] w-[46px] flex-none rounded-[9px] object-cover max-[351px]:h-[46px] max-[351px]:w-[38px]"
      />
      <span>
        <span className="block text-[18px] font-medium tracking-[-0.02em] max-[861px]:whitespace-nowrap max-[351px]:text-base">
          {productName}
        </span>
        <span className="text-[15px] text-(--soft) max-[351px]:text-[13px]">{t("variant")}</span>
      </span>
    </p>
  )
}

function Entry({ from, units }: Change) {
  const t = useTranslations("marketing.stock")
  const landed = from === "delivery"
  return (
    <li
      className={cn(
        "flex h-12 items-center gap-[11px] max-[351px]:gap-2",
        landed && "text-[#14552f]",
        "motion-safe:first:animate-in motion-safe:first:duration-400 motion-safe:first:fade-in"
      )}
    >
      {landed ? (
        <span
          aria-hidden
          className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-[#dcf0e2] text-[#14552f]"
        >
          <PackageCheck className="size-[19px]" strokeWidth={1.75} />
        </span>
      ) : (
        <ChannelMark channel={from} />
      )}
      <span className="max-[381px]:leading-tight">
        {landed ? t("landed", { number: orderNumberInText }) : t("order", { store: channelNames[from] })}
      </span>
      <span className="ms-auto font-medium whitespace-nowrap tabular-nums">
        {units < 0 ? t("fewer", { count: -units }) : t("added", { count: units })}
      </span>
    </li>
  )
}

// Every store sells from one count. An order comes in, and the new count goes back out.
export function StockSync() {
  const t = useTranslations("marketing.stock")
  const { number } = useDemo()
  const dir = useDir()
  const [{ feed, stale }, change] = useState(restingState)
  const { ref, held, toggle } = useMotion<HTMLElement>((stage) =>
    playStock(stage, { number, sold: (count) => t("sold", { count }), change })
  )
  const total = number(restingStock.fba + restingStock.oakland + restingStock.austin)
  return (
    <figure
      ref={ref}
      aria-label={t("label")}
      dir="ltr"
      className={cn(
        "relative grid grid-rows-[1fr_auto] gap-[clamp(112px,9vw,128px)] leading-[1.35]",
        // What travels along the wires, which ./stock-motion makes.
        "[&_.stock-parcel]:pointer-events-none [&_.stock-parcel]:absolute [&_.stock-parcel]:top-0 [&_.stock-parcel]:left-0 [&_.stock-parcel]:z-2 [&_.stock-parcel]:rounded-[9px] [&_.stock-parcel]:bg-(--ink) [&_.stock-parcel]:px-[11px] [&_.stock-parcel]:py-[5px] [&_.stock-parcel]:text-[15px] [&_.stock-parcel]:leading-[1.3] [&_.stock-parcel]:font-medium [&_.stock-parcel]:whitespace-nowrap [&_.stock-parcel]:text-white [&_.stock-parcel]:tabular-nums [&_.stock-parcel]:will-change-transform [&_.stock-parcel[data-outward=true]]:bg-[#c23c16]"
      )}
    >
      <svg aria-hidden className="absolute inset-0 size-full overflow-visible">
        {channels.map((channel) => (
          <path key={channel} data-wire={channel} className={cn(wire, "stroke-[#c5cbd0]")} />
        ))}
        {channels.map((channel) => (
          <path
            key={channel}
            data-light={channel}
            pathLength={1}
            strokeLinecap="round"
            className={cn(wire, "stroke-(--ink) stroke-3 opacity-0 data-[outward=true]:stroke-(--orange)")}
          />
        ))}
      </svg>
      <ul className="relative z-1 grid grid-cols-3 gap-2.5 max-[861px]:gap-2 max-[351px]:gap-[5px]">
        {channels.map((channel) => (
          <li
            key={channel}
            data-shop={channel}
            className="grid min-w-0 gap-3 rounded-2xl bg-white px-[18px] pt-4 pb-3.5 max-[861px]:gap-[9px] max-[861px]:rounded-[13px] max-[861px]:px-2.5 max-[861px]:pt-[13px] max-[861px]:pb-[11px] max-[351px]:px-2"
          >
            <ChannelLogo channel={channel} />
            <p dir={dir} className="flex flex-wrap items-center gap-x-2 max-[861px]:gap-x-1.5 max-[351px]:gap-x-1">
              <span
                data-count={channel}
                className="text-[24px] leading-[1.15] font-medium tracking-[-0.04em] tabular-nums max-[861px]:text-[19px] max-[351px]:text-[16.5px]"
              >
                {total}
              </span>
              <span
                data-tick={channel}
                aria-hidden
                className={cn(
                  "grid size-5 place-items-center rounded-md max-[861px]:size-[17px] max-[351px]:size-[15px]",
                  stale[channel] ? "bg-(--mid) text-transparent" : "bg-[#1c7c43] text-white"
                )}
              >
                <Check className="size-3.5 max-[861px]:size-3" strokeWidth={3} />
              </span>
              <span className="w-full text-[15px] text-(--soft) max-[861px]:text-[14px] max-[351px]:text-[13px]">
                {t("available")}
              </span>
            </p>
          </li>
        ))}
      </ul>
      <div className="relative flex flex-col justify-between gap-[18px] rounded-[18px] bg-white px-[22px] pt-[50px] pb-3.5 max-[861px]:px-4 max-[861px]:pt-12 max-[861px]:pb-2 max-[351px]:px-3.5">
        <HoldButton
          held={held}
          onToggle={toggle}
          className="absolute right-0 bottom-[calc(100%+8px)] text-(--soft) hover:text-(--ink)"
        />
        <div
          data-hub=""
          className="absolute -top-[34px] left-1/2 -ml-[34px] grid size-[68px] place-items-center rounded-[26%] bg-(--orange) text-(--ink) shadow-[0_0_0_6px_var(--steel)]"
        >
          <Rings />
          <PackedMark className="w-[62%]" />
        </div>
        <div dir={dir} className="flex items-center justify-between gap-3 max-[351px]:gap-2">
          <Item className="max-[861px]:gap-2.5 max-[351px]:gap-2" />
          <p className="text-end">
            <span
              data-count="total"
              className="block text-[48px] leading-[0.95] font-medium tracking-[-0.05em] tabular-nums max-[861px]:text-[38px] max-[351px]:text-[28px]"
            >
              {total}
            </span>
            <span className="text-[15px] text-(--soft) max-[351px]:text-[13px]">{t("available")}</span>
          </p>
        </div>
        <ul dir={dir} className="grid gap-[9px]">
          {places.map((place) => (
            <li key={place} className="grid grid-cols-[6.2em_minmax(0,1fr)_3em] items-center gap-3">
              <span>{t(`places.${place}`)}</span>
              <span className="h-2.5 overflow-hidden rounded-[5px] bg-(--steel)">
                <span
                  data-bar={place}
                  style={{ width: `${restingStock[place] / 12}%` }}
                  className="block h-full min-w-[3px] rounded-[inherit] bg-(--ink) transition-[width] duration-1100 ease-(--out) motion-reduce:transition-none"
                />
              </span>
              <span data-count={place} className="text-end font-medium tabular-nums">
                {number(restingStock[place])}
              </span>
            </li>
          ))}
        </ul>
        <div className="relative h-36 overflow-hidden max-[861px]:text-[15.5px] max-[351px]:text-[13.5px]">
          {/* A new change slides the list down by a row, so the list starts over with each one. */}
          <ol
            key={feed[0]?.id}
            dir={dir}
            aria-label={t("latest")}
            className="motion-safe:animate-in motion-safe:duration-520 motion-safe:ease-(--out) motion-safe:slide-in-from-top-12"
          >
            {feed.map((entry) => (
              <Entry key={entry.id} {...entry} />
            ))}
          </ol>
        </div>
      </div>
    </figure>
  )
}

// The rings that spread from Copacker's mark when something reaches it.
export function Rings() {
  return [0, 160].map((delay) => (
    <span
      key={delay}
      data-ring={delay}
      className="absolute inset-0 rounded-[inherit] border-2 border-(--orange) opacity-0"
    />
  ))
}
