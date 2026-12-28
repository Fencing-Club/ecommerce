import { useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { CookieBanner } from "./cookie-banner"
import { Footer } from "./footer"
import { Nav } from "./nav"
import { Below } from "./parts"
import type { SitePage } from "./site-links"
import { frame } from "./site-styles"
import "./stylesheet"

// The marketing site's frame, shared by its pages: the ground and type, the bar across the top and the footer. `page`
// is which of them it holds; the contact page closes on its own form, so it goes without the footer.
export function Site({ page = "other", children }: { page?: SitePage; children: React.ReactNode }) {
  const [cookieSettings, setCookieSettings] = useState(false)
  const cookieButton = useRef<HTMLButtonElement>(null)
  const closeCookies = () => {
    if (cookieSettings) {
      cookieButton.current?.focus()
    }
    setCookieSettings(false)
  }
  return (
    <div
      className={cn(
        frame,
        "relative min-h-svh overflow-x-clip",
        // Without a footer to scroll past, the cookie banner would sit on the form's Send button on a phone.
        page === "contact" && "max-[861px]:has-[[aria-labelledby=cookie-banner-title]]:pb-64"
      )}
    >
      <CookieBanner page={page} reopened={cookieSettings} onClose={closeCookies} />
      <Nav page={page} />
      {children}
      {page !== "contact" && (
        <Below tall={[850, 600]}>
          <Footer page={page} cookieButton={cookieButton} onCookieSettings={() => setCookieSettings(true)} />
        </Below>
      )}
    </div>
  )
}
