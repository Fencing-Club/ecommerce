import { Link } from "@tanstack/react-router"

// The pages the site's frame knows, and the sections of the two that sell Copacker. A section's key is its name under
// marketing.topics, and its id is where a link jumps to.
export type SitePage = "sellers" | "suppliers" | "contact" | "legal" | "other"

const paths = {
  sellers: "/",
  suppliers: "/suppliers",
  contact: "/contact",
  privacy: "/privacy",
  terms: "/terms"
} as const
export type Destination = keyof typeof paths

export const sections = {
  sellers: [
    { key: "purchaseOrders", id: "purchase-orders" },
    { key: "orderTracking", id: "tracking" },
    { key: "splitShipments", id: "split" },
    { key: "inventorySync", id: "inventory" },
    { key: "restocking", id: "restocking" },
    { key: "reporting", id: "reporting" },
    { key: "mcp", id: "mcp" }
  ],
  suppliers: [
    { key: "catalogs", id: "catalogs" },
    { key: "catalogPricing", id: "pricing" },
    { key: "buyerOrders", id: "orders" },
    { key: "amazonPaperwork", id: "amazon" },
    { key: "freightHandoffs", id: "freight" },
    { key: "mcp", id: "mcp" }
  ]
} as const

// The few the bar has room for, some by a shorter name.
export const barSections = {
  sellers: [
    { key: "purchaseOrders", id: "purchase-orders" },
    { key: "inventory", id: "inventory" },
    { key: "restocking", id: "restocking" },
    { key: "reporting", id: "reporting" },
    { key: "mcp", id: "mcp" }
  ],
  suppliers: [
    { key: "catalogs", id: "catalogs" },
    { key: "orders", id: "orders" },
    { key: "amazonPrep", id: "amazon" },
    { key: "freight", id: "freight" },
    { key: "mcp", id: "mcp" }
  ]
} as const

// A link to a page of the site, or a section of it. To a section of the page it's on, it's a plain anchor, which
// scrolls there again however often it's pressed.
export function SiteLink({
  from,
  to,
  section,
  children,
  ...props
}: { from: SitePage; to: Destination; section?: string } & Omit<React.ComponentPropsWithRef<"a">, "href">) {
  if (from === to && section) {
    return (
      <a href={`#${section}`} {...props}>
        {children}
      </a>
    )
  }
  return (
    <Link to={paths[to]} hash={section} {...props}>
      {children}
    </Link>
  )
}

// Copacker lets teams in a few at a time, so the way in is the waitlist: at the foot of the page, or of the sellers' one.
export function WaitlistLink({ from, ...props }: { from: SitePage } & Omit<React.ComponentPropsWithRef<"a">, "href">) {
  return <SiteLink from={from} to={from === "suppliers" ? "suppliers" : "sellers"} section="join" {...props} />
}
