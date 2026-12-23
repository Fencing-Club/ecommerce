import type { Page } from "@playwright/test"
import { expect, test } from "../fixtures"

// The scenes and the menus need the page's own script.
async function open(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true")
}

test.describe("landing page", () => {
  test("shows the hero and links to the waitlist", { tag: ["@smoke", "@mobile"] }, async ({ page }) => {
    await open(page, "/")
    await expect(page).toHaveTitle("Copacker: Restock FBA in fewer steps")
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Restock FBA in fewer steps.")
    await page.getByRole("link", { name: "Join the waitlist" }).first().click()
    await expect(page).toHaveURL(/\/#join$/)
    await expect(page.getByRole("heading", { name: "Get early access." })).toBeInViewport()
    await expect(page.getByRole("radio", { name: "I sell" })).toBeChecked()
  })

  test("fits its screen from side to side", { tag: ["@smoke", "@mobile"] }, async ({ page }) => {
    for (const path of ["/", "/suppliers", "/contact"]) {
      await open(page, path)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    }
  })

  // One chunk that mixes the portal's code with theirs is enough to send visitors all of it, and nothing looks wrong.
  test("the public pages download none of the app", { tag: "@smoke" }, async ({ request }) => {
    test.skip(Boolean(process.env.E2E_DEV), "Only a build puts modules together into chunks.")
    for (const path of ["/", "/suppliers", "/contact", "/privacy", "/terms"]) {
      const html = await (await request.get(path)).text()
      const scripts = new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((match) => match[1]!))
      const sizes = await Promise.all(
        [...scripts].map(async (script) => (await (await request.get(script)).body()).length)
      )
      const total = sizes.reduce((sum, size) => sum + size, 0)
      // Before compression. React and the router are most of it; the portal's shell alone would go over.
      expect(total, `${path} loads its scripts`).toBeGreaterThan(300_000)
      expect(total, `${path} downloads ${Math.round(total / 1000)} KB of JavaScript`).toBeLessThan(900_000)
    }
  })

  test("the bar leads to each section, and to the suppliers' page", { tag: "@smoke" }, async ({ page }) => {
    await open(page, "/")
    const nav = page.getByRole("navigation", { name: "Main" })
    for (const [name, id] of [
      ["Purchase orders", "purchase-orders"],
      ["Inventory", "inventory"],
      ["Restocking", "restocking"],
      ["Reporting", "reporting"],
      ["MCP & CLI", "mcp"]
    ] as const) {
      await nav.getByRole("link", { name }).click()
      await expect(page).toHaveURL(new RegExp(`/#${id}$`))
      await expect(page.locator(`#${id}`)).toBeInViewport()
    }

    await nav.getByRole("link", { name: "Suppliers" }).click()
    await expect(page).toHaveURL(/\/suppliers$/)
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Turn your catalog into orders.")
    await expect(nav.getByRole("link", { name: "Suppliers" })).toHaveAttribute("aria-current", "page")
    await expect(page.getByRole("radio", { name: "I supply" })).toBeChecked()
  })

  test("the footer leads to Contact, Privacy and Terms", { tag: "@smoke" }, async ({ page }) => {
    await open(page, "/")
    const footer = page.getByRole("contentinfo")
    await footer.getByRole("link", { name: "Privacy" }).click()
    await expect(page).toHaveURL(/\/privacy$/)
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy policy")

    await footer.getByRole("link", { name: "Terms" }).click()
    await expect(page).toHaveURL(/\/terms$/)
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Terms of service")

    await footer.getByRole("link", { name: "Contact" }).click()
    await expect(page).toHaveURL(/\/contact$/)
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How can we help?")
  })

  test("a phone's menu opens, closes and leads on", { tag: ["@smoke", "@mobile"] }, async ({ page, isMobile }) => {
    test.skip(!isMobile, "The bar shows its links on a wide screen.")
    await open(page, "/")
    const menu = page.getByRole("navigation", { name: "Menu" })
    await expect(menu).toBeHidden()
    await page.getByText("Menu", { exact: true }).click()
    await expect(menu).toBeVisible()
    await menu.getByRole("link", { name: "Restocking" }).click()
    await expect(menu).toBeHidden()
    await expect(page.getByRole("heading", { name: "Know when to reorder." })).toBeInViewport()
  })

  test("one FAQ answer is open at a time", { tag: "@smoke" }, async ({ page }) => {
    await open(page, "/#questions")
    const questions = page.locator("#questions details")
    const answer = (index: number) => questions.nth(index).locator("p")
    await expect(answer(0)).toBeVisible()
    await questions.nth(1).locator("summary").click()
    await expect(answer(1)).toBeVisible()
    await expect(answer(0)).toBeHidden()

    // The keyboard works them too.
    await questions.nth(0).locator("summary").focus()
    await page.keyboard.press("Enter")
    await expect(answer(0)).toBeVisible()
    await expect(answer(1)).toBeHidden()
    await page.keyboard.press("Enter")
    await expect(answer(0)).toBeHidden()
  })

  test("the journey plays as the page scrolls", { tag: "@smoke" }, async ({ page }) => {
    await open(page, "/")
    const milestones = page.getByRole("navigation", { name: "Shipment milestones" })
    await milestones.scrollIntoViewIfNeeded()
    const last = milestones.getByRole("link").last()
    await last.click()
    await expect(last).toHaveAttribute("aria-current", "step")
  })

  test("the waitlist turns down an email that isn't one", { tag: "@smoke" }, async ({ page }) => {
    await open(page, "/#join")
    const signups: string[] = []
    page.on("request", (request) => {
      if (request.url().includes("/api/mailing-list")) {
        signups.push(request.url())
      }
    })
    const email = page.getByRole("textbox", { name: "Email" })
    const join = page.getByRole("button", { name: "Join the waitlist" })

    // Empty, then malformed: the form's own check stops it before anything is sent.
    await join.click()
    await expect(page.getByText("Enter a valid email address")).toBeVisible()
    await expect(email).toBeFocused()
    await email.fill("not-an-email")
    await join.click()
    await expect(page.getByText("Enter a valid email address")).toBeVisible()
    await expect(email).toHaveAttribute("aria-invalid", "true")
    await expect(page.getByText("You’re on the waitlist.")).toBeHidden()
    expect(signups).toEqual([])
  })

  test("the waitlist endpoint turns down a malformed email", { tag: "@smoke" }, async ({ request, baseURL }) => {
    // The page's own form sends its origin; a request without one is refused before the email is read.
    const response = await request.post("/api/mailing-list", {
      data: { email: "not-an-email", role: "seller" },
      headers: { Origin: new URL(baseURL ?? "http://127.0.0.1").origin }
    })
    expect(response.status()).toBe(400)
    expect(await response.json()).toMatchObject({ error: "Enter a valid email address." })
  })
})
