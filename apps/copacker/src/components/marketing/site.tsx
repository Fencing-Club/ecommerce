import { cn } from "@/lib/utils"
import { Footer } from "./footer"
import { Nav } from "./nav"
import type { SitePage } from "./site-links"
import { frame } from "./site-styles"
import "./stylesheet"

// The marketing site's frame, shared by its pages: the ground and type, the bar across the top and the footer. `page`
// is which of them it holds; the contact page closes on its own form, so it goes without the footer.
export function Site({ page = "other", children }: { page?: SitePage; children: React.ReactNode }) {
  return (
    <div className={cn(frame, "relative min-h-svh overflow-x-clip")}>
      <Nav page={page} />
      {children}
      {page !== "contact" && <Footer page={page} />}
    </div>
  )
}
