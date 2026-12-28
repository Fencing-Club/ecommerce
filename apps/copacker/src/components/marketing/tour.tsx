import { Tabs, TabsContent, TabsList, TabsTrigger } from "@buildkitgg/shadcn"
import type { LucideIcon } from "lucide-react"
import { Suspense } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { focusLine, sectionTitle } from "./site-styles"

export type Job = { icon: LucideIcon; name: string; text: string; section: string }
export type Screen = { image: string; name: string; caption: string; alt: string }

// Every job Copacker does in a sentence, each a link to its section, then the app itself: one window, and the visitor
// picks the screen.
export function Tour({ title, jobs, screens }: { title: string; jobs: Job[]; screens: Screen[] }) {
  const t = useTranslations("marketing.tour")
  return (
    <section aria-labelledby="tour-title" className="px-(--pad) pt-(--space)">
      <h2 id="tour-title" className={sectionTitle}>
        {title}
      </h2>
      <ul
        className={cn(
          "mt-[clamp(28px,3vw,44px)] grid gap-x-8 gap-y-9 max-[1081px]:grid-cols-2 max-[861px]:grid-cols-[minmax(0,1fr)] max-[861px]:gap-[22px]",
          jobs.length === 6 ? "grid-cols-3" : "grid-cols-4"
        )}
      >
        {jobs.map(({ icon: Icon, name, text, section }) => (
          <li key={section}>
            <a
              href={`#${section}`}
              className={cn(
                "group block rounded-lg max-[861px]:grid max-[861px]:grid-cols-[22px_1fr] max-[861px]:gap-x-3.5",
                focusLine
              )}
            >
              <Icon aria-hidden className="size-6" strokeWidth={1.75} />
              <span className="mt-3 block text-[18px] font-medium tracking-[-0.02em] group-hover:underline group-hover:underline-offset-[0.2em] max-[861px]:-mt-px">
                {name}
              </span>
              <span className="mt-1 block max-w-[22em] text-(--soft) max-[861px]:col-start-2 max-[861px]:mt-0.5 max-[861px]:max-w-none">
                {text}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {/* The tabs measure themselves as they start, so they start apart from the list. */}
      <Suspense>
        <Tabs
          defaultValue={screens[0]?.image}
          className="mt-[clamp(40px,4.6vw,64px)] block overflow-hidden rounded-(--r) bg-(--steel) px-[clamp(16px,5vw,72px)] pt-[clamp(16px,2vw,28px)] max-[601px]:mx-[calc(var(--pad)*-1)] max-[601px]:rounded-none max-[601px]:px-0 max-[601px]:pt-[18px]"
        >
          <TabsList
            activateOnFocus
            aria-label={t("label")}
            className="mx-auto flex w-max max-w-full rounded-[13px] bg-(--mid) p-1 group-data-horizontal/tabs:h-auto"
          >
            {screens.map(({ image, name }) => (
              <TabsTrigger
                key={image}
                value={image}
                className={cn(
                  "h-auto min-h-10 flex-none rounded-[10px] border-0 px-[18px] text-base text-(--ink) group-data-[variant=default]/tabs-list:data-active:shadow-[0_1px_2px_rgb(23_24_26/0.16)] hover:text-(--ink) focus-visible:ring-0 data-active:bg-white data-active:text-(--ink) max-[861px]:px-3.5 max-[861px]:text-[15.5px] max-[351px]:px-[9px] max-[351px]:text-sm",
                  focusLine
                )}
              >
                {name}
              </TabsTrigger>
            ))}
          </TabsList>
          {screens.map(({ image, caption, alt }) => (
            <TabsContent
              key={image}
              value={image}
              className={cn("group text-[17px]", focusLine, "focus-visible:-outline-offset-6")}
            >
              <figure>
                <figcaption className="mx-auto mt-4 mb-6 max-w-[40em] text-center text-pretty text-(--soft) max-[601px]:mx-5 max-[601px]:mt-3.5 max-[601px]:mb-[18px]">
                  {caption}
                </figcaption>
                {/* A phone shows the part of each screen that matters, at a size people can read. With its shape set, the
                    screen isn't fetched or drawn until it's near. */}
                <div className="aspect-[1.72] overflow-hidden [content-visibility:auto] rounded-t-[14px] bg-white shadow-[0_0_0_1px_rgb(23_24_26/0.08),0_24px_60px_-24px_rgb(23_24_26/0.3)] motion-safe:animate-in motion-safe:duration-600 motion-safe:ease-(--out) motion-safe:fade-in motion-safe:slide-in-from-bottom-4 max-[601px]:ml-5 max-[601px]:aspect-[0.92] max-[601px]:rounded-tr-none">
                  <img
                    src={`/marketing/screen-${image}.webp`}
                    width={2048}
                    height={1376}
                    alt={alt}
                    loading="lazy"
                    decoding="async"
                    className="w-full max-[601px]:-ml-[165px] max-[601px]:w-[880px] max-[601px]:max-w-none"
                  />
                </div>
              </figure>
            </TabsContent>
          ))}
        </Tabs>
      </Suspense>
    </section>
  )
}
