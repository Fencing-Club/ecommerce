import { Suspense } from "react"
import { cn } from "@/lib/utils"
import { Headline } from "./headline"
import { arrive, card } from "./site-styles"
import { useDir } from "./use-dir"

// How the hero's cards sit over the picture, and when each comes in.
const place = {
  order: "col-start-1 row-span-2 row-start-1 max-[861px]:row-auto",
  trip: "col-start-1 max-w-[344px] [animation-delay:.75s] max-[861px]:max-w-none",
  papers: "col-start-1 max-w-[390px] [animation-delay:.75s] max-[861px]:max-w-none",
  date: "col-start-2 row-start-1 justify-self-end px-[18px] py-3.5 whitespace-nowrap [animation-delay:1.5s] max-[1181px]:p-3.5 max-[861px]:absolute max-[861px]:px-[18px] max-[861px]:py-3.5 max-[861px]:bottom-3.5 max-[861px]:left-3.5 max-[861px]:[grid-area:auto]"
}

// One of the cards over the hero's picture (HeroStage).
export function HeroCard({ spot, children }: { spot: keyof typeof place; children: React.ReactNode }) {
  return (
    // The picture has its cartons on the right in every language, so the cards keep their places and only their words
    // turn right to left.
    <div
      dir={useDir()}
      className={cn(
        card,
        arrive,
        "self-start shadow-[0_1px_2px_rgb(60_14_0/0.2),0_24px_44px_-18px_rgb(60_14_0/0.55)]",
        spot === "order" && "[animation-delay:.15s]",
        place[spot]
      )}
    >
      {children}
    </div>
  )
}

// A date worth knowing, with what it's for above it and more below.
export function HeroDate({ label, date, detail }: { label: string; date: string; detail: string }) {
  return (
    <HeroCard spot="date">
      <p className="text-[15px] text-(--soft)">{label}</p>
      <p className="text-[28px] leading-[1.2] font-medium tracking-[-0.04em]">{date}</p>
      <p className="text-[15px] text-(--soft)">{detail}</p>
    </HeroCard>
  )
}

// One order on its way: cards over a picture of packed cartons.
export function HeroStage({ alt, children }: { alt: string; children: React.ReactNode }) {
  return (
    <div
      dir="ltr"
      className="relative isolate grid min-h-[min(650px,calc(100svh-180px))] grid-cols-[minmax(0,390px)_minmax(min-content,1fr)] grid-rows-[auto_auto_1fr] gap-3 overflow-hidden rounded-(--r) bg-(--orange) p-7 max-[1181px]:p-[18px] max-[1081px]:min-h-[620px] max-[861px]:min-h-0 max-[861px]:grid-cols-[minmax(0,1fr)] max-[861px]:grid-rows-none max-[861px]:gap-2.5 max-[861px]:p-3.5 max-[861px]:pb-[58vw]"
    >
      <picture className="contents">
        {/* On a phone the picture fades into the panel's color. The fade is in the file, as a mask is slow to draw. */}
        <source
          media="(width < 861px)"
          srcSet="/marketing/stage-phone.webp"
          width={1567}
          height={1536}
          className="hidden"
        />
        <img
          src="/marketing/stage.webp"
          width={1824}
          height={1536}
          alt={alt}
          fetchPriority="high"
          className="absolute inset-0 -z-10 size-full object-cover object-[100%_100%] max-[861px]:top-auto max-[861px]:aspect-[1.02] max-[861px]:h-auto"
        />
      </picture>
      {children}
    </div>
  )
}

// What the page is for, beside its picture (HeroStage). React starts the picture by itself, so the words don't wait for
// its cards.
export function Hero({
  turns,
  end,
  text,
  actions,
  children
}: {
  turns: string[]
  end: string
  text: string
  actions: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section
      aria-labelledby="hero-title"
      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.26fr)] items-center gap-x-[clamp(32px,4vw,60px)] gap-y-10 px-(--pad) pt-22 max-[1081px]:grid-cols-[minmax(0,1fr)] max-[1081px]:pt-26 max-[861px]:pt-22"
    >
      <div>
        <Headline id="hero-title" turns={turns} end={end} />
        <p className="mt-[22px] max-w-[25em] text-[clamp(19px,1.45vw,21px)] leading-[1.45] text-pretty text-(--soft)">
          {text}
        </p>
        <div className="mt-[30px] flex flex-wrap gap-2.5 max-[861px]:*:flex-1 max-[861px]:*:px-3">{actions}</div>
      </div>
      <Suspense>{children}</Suspense>
    </section>
  )
}
