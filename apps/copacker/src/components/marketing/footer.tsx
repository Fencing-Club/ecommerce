import { useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { FooterName } from "./footer-name"
import { sections, SiteLink, type SitePage } from "./site-links"
import { focusLine } from "./site-styles"

const link = cn("inline-block rounded-lg py-[5px] text-(--soft) hover:underline max-[861px]:py-2", focusLine)

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="text-base leading-normal font-medium">{title}</h2>
      <ul className="mt-2">{children}</ul>
    </div>
  )
}

// Where everything is, then the name to play with (./footer-name).
export function Footer({
  page,
  cookieButton,
  onCookieSettings
}: {
  page: SitePage
  cookieButton?: React.Ref<HTMLButtonElement>
  onCookieSettings: () => void
}) {
  const t = useTranslations("marketing")
  // Read once, in a lazy initializer, so the year is not recomputed on each render.
  const [year] = useState(() => new Date().getFullYear())
  return (
    <footer className="bg-white px-(--gap) pb-(--gap)">
      <FooterName>
        <nav
          aria-label={t("site.footer.label")}
          className="grid grid-cols-4 gap-x-8 gap-y-10 px-(--inset) pt-[clamp(40px,4.4vw,64px)] max-[1081px]:grid-cols-3 max-[861px]:grid-cols-2 max-[861px]:px-3.5"
        >
          {(["sellers", "suppliers"] as const).map((audience) => (
            <Column key={audience} title={t(`site.${audience}`)}>
              {sections[audience].map(({ key, id }) => (
                <li key={id}>
                  <SiteLink from={page} to={audience} section={id} className={link}>
                    {t(`topics.${key}`)}
                  </SiteLink>
                </li>
              ))}
            </Column>
          ))}
          <Column title="Copacker">
            <li>
              <SiteLink from={page} to="contact" className={link}>
                {t("site.contact")}
              </SiteLink>
            </li>
            <li>
              <SiteLink from={page} to="privacy" className={link}>
                {t("site.footer.privacy")}
              </SiteLink>
            </li>
            <li>
              <SiteLink from={page} to="terms" className={link}>
                {t("site.footer.terms")}
              </SiteLink>
            </li>
            <li>
              <button
                ref={cookieButton}
                type="button"
                className={cn(link, "cursor-pointer text-start")}
                onClick={onCookieSettings}
              >
                {t("site.footer.cookies")}
              </button>
            </li>
          </Column>
          <p className="text-end text-(--soft) max-[1081px]:col-span-full max-[1081px]:text-start">
            © {year} Better Apps
          </p>
        </nav>
      </FooterName>
    </footer>
  )
}
