import { useEffect, useRef, useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { Wordmark } from "./parts"
import { barSections, SiteLink, type SitePage, WaitlistLink } from "./site-links"
import { cta, focusLine } from "./site-styles"

// Which of the two pages this is, for the people it's written for.
function Audience({ page, inBar, className }: { page: SitePage; inBar?: boolean; className?: string }) {
  const t = useTranslations("marketing.site")
  return (
    <div
      className={cn(
        "flex rounded-[11px] bg-(--mid) p-[3px] text-(--ink)",
        inBar && "group-data-clear/nav:bg-white",
        className
      )}
    >
      {(["sellers", "suppliers"] as const).map((audience) => (
        <SiteLink
          key={audience}
          from={page}
          to={audience}
          aria-current={page === audience ? "page" : undefined}
          className={cn(
            "flex-1 rounded-lg px-[13px] text-center text-[15.5px] leading-9 font-medium whitespace-nowrap aria-[current=page]:bg-white aria-[current=page]:shadow-[0_1px_2px_rgb(23_24_26/0.16)]",
            inBar &&
              "group-data-clear/nav:aria-[current=page]:bg-(--mid) group-data-clear/nav:aria-[current=page]:shadow-none",
            focusLine
          )}
        >
          {t(audience)}
        </SiteLink>
      ))}
    </div>
  )
}

function Links({ page, className }: { page: SitePage; className: string }) {
  const t = useTranslations("marketing")
  const audience = page === "suppliers" ? "suppliers" : "sellers"
  const here = page === audience ? barSections[audience] : []
  return (
    <>
      {here.map(({ key, id }) => (
        <SiteLink key={id} from={page} to={audience} section={id} className={className}>
          {t(`topics.${key}`)}
        </SiteLink>
      ))}
      <SiteLink from={page} to="contact" aria-current={page === "contact" ? "page" : undefined} className={className}>
        {t("site.contact")}
      </SiteLink>
    </>
  )
}

// The links behind a button, where the bar is too narrow for them. It closes on Escape, on a click outside it and once
// a link in it is followed.
function Menu({ page }: { page: SitePage }) {
  const t = useTranslations("marketing.site")
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: MouseEvent) => {
      const menu = ref.current
      const target = event.target instanceof Element ? event.target : null
      if (menu?.open && (!menu.contains(target) || target?.closest("nav a"))) {
        menu.open = false
      }
    }
    const escape = (event: KeyboardEvent) => {
      const menu = ref.current
      if (menu?.open && event.key === "Escape") {
        menu.open = false
        menu.querySelector("summary")?.focus()
      }
    }
    addEventListener("click", close)
    addEventListener("keydown", escape)
    return () => {
      removeEventListener("click", close)
      removeEventListener("keydown", escape)
    }
  }, [])
  return (
    <details
      ref={ref}
      className="flex-none text-(--ink) min-[861px]:relative min-[1241px]:[&:not(:lang(es),:lang(fr),:lang(it),:lang(uk))]:hidden min-[1401px]:hidden"
    >
      <summary
        className={cn(
          "grid min-h-11 cursor-pointer list-none place-items-center rounded-xl bg-(--mid) px-4 text-[15.5px] font-medium group-data-clear/nav:bg-white max-[861px]:px-3 [&::-webkit-details-marker]:hidden",
          focusLine
        )}
      >
        {t("menu")}
      </summary>
      <nav
        aria-label={t("menu")}
        className="absolute end-0 top-13 grid w-[260px] rounded-[18px] bg-white p-2.5 shadow-[0_0_0_1px_rgb(23_24_26/0.06),0_20px_50px_-10px_rgb(23_24_26/0.35)] max-[861px]:end-(--pad) max-[861px]:top-[62px]"
      >
        <Audience page={page} className="mb-1.5" />
        <Links
          page={page}
          className={cn("rounded-lg px-3 py-2.5 font-medium hover:underline hover:underline-offset-4", focusLine)}
        />
      </nav>
    </details>
  )
}

// Whether the bar is over the journey, which runs under it, and whether that's the stretch at sea, in orange. The
// journey marks itself with data-scene, and data-tone="light" while light words read best on it. Once it starts to
// scroll away its words pass under the bar, which covers them.
function useGround() {
  const [scene, setScene] = useState<"none" | "clear" | "light">("none")
  useEffect(() => {
    const target = document.querySelector<HTMLElement>("[data-scene]")
    if (!target) {
      return
    }
    const check = () => {
      const { top, bottom } = target.getBoundingClientRect()
      if (target.dataset.scene === "still" || top > 36 || bottom < innerHeight - 40) {
        setScene("none")
      } else {
        setScene(target.dataset.tone === "light" ? "light" : "clear")
      }
    }
    check()
    const changes = new MutationObserver(check)
    changes.observe(target, { attributes: true, attributeFilter: ["data-tone", "data-scene"] })
    addEventListener("scroll", check, { passive: true })
    addEventListener("resize", check)
    return () => {
      changes.disconnect()
      removeEventListener("scroll", check)
      removeEventListener("resize", check)
    }
  }, [])
  return scene
}

// The bar across the top of every page: white, except over the journey, where it takes the scene's color.
export function Nav({ page }: { page: SitePage }) {
  const t = useTranslations("marketing.site")
  const scene = useGround()
  return (
    <header
      data-clear={scene === "none" ? undefined : ""}
      data-light={scene === "light" ? "" : undefined}
      className="group/nav fixed inset-x-0 top-0 z-30 flex h-18 items-center gap-3 bg-white px-(--pad) transition-[background-color,color] duration-300 data-clear:bg-transparent data-light:text-white max-[861px]:h-16 max-[861px]:gap-1.5"
    >
      <SiteLink
        from={page}
        to={page === "suppliers" ? "suppliers" : "sellers"}
        aria-label={t("home")}
        className={cn("me-auto min-w-0 rounded-lg group-data-light/nav:[--focus:white]", focusLine)}
      >
        <Wordmark className="h-[22px] w-auto max-w-full max-[861px]:h-[18px]" />
      </SiteLink>
      {/* The links are longer in some languages, and take over from the menu once there's room for them. */}
      <nav
        aria-label={t("mainNav")}
        className="flex items-center gap-3.5 max-[1401px]:[&:is(:lang(es),:lang(fr),:lang(it),:lang(uk))]:hidden max-[1241px]:hidden"
      >
        <Audience page={page} inBar />
        <div className="flex">
          <Links
            page={page}
            className={cn(
              "rounded-lg px-[11px] text-[15.5px] leading-11 font-medium whitespace-nowrap hover:underline hover:underline-offset-4 group-data-light/nav:[--focus:white]",
              focusLine
            )}
          />
        </div>
      </nav>
      <Menu page={page} />
      <WaitlistLink
        from={page}
        className={cn(
          cta,
          "min-h-[42px] flex-none rounded-[11px] px-4 text-[15.5px] group-data-light/nav:bg-white group-data-light/nav:text-(--ink) group-data-light/nav:hover:bg-[#eceff0] max-[861px]:min-h-11 max-[861px]:px-3"
        )}
      >
        {t("joinWaitlist")}
      </WaitlistLink>
    </header>
  )
}
