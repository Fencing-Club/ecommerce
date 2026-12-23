import { expect, test } from "../fixtures"

// The form is checked but never sent: sending emails Copacker through Resend.
test.describe("contact page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/contact")
  })

  test("offers a topic for each kind of message", { tag: ["@smoke", "@mobile"] }, async ({ page }) => {
    await expect(page).toHaveTitle("Contact Copacker")
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How can we help?")
    const topic = page.getByRole("combobox", { name: "What’s this about?" })
    await expect(topic).toHaveValue("Early access")
    await expect(topic.getByRole("option")).toHaveText([
      "Early access",
      "A walkthrough",
      "Support",
      "Partnerships",
      "Press",
      "Something else"
    ])
    await topic.selectOption("Press")
    await expect(topic).toHaveValue("Press")
  })

  test("asks for a name, a valid email and a message", { tag: "@smoke" }, async ({ page }) => {
    const sent: string[] = []
    page.on("request", (request) => {
      if (request.url().includes("/api/contact")) {
        sent.push(request.url())
      }
    })
    const name = page.getByRole("textbox", { name: "Your name" })
    const email = page.getByRole("textbox", { name: "Email" })
    const company = page.getByRole("textbox", { name: "Company" })
    const message = page.getByRole("textbox", { name: "Message" })
    await expect(name).toBeVisible()
    await expect(company).toBeVisible()

    await page.getByRole("button", { name: "Send message" }).click()
    await expect(page.getByText("Enter your name")).toBeVisible()
    await expect(page.getByText("Enter a valid email address")).toBeVisible()
    await expect(page.getByText("Write your message")).toBeVisible()
    await expect(name).toHaveAttribute("aria-invalid", "true")
    // Company is optional.
    await expect(company).not.toHaveAttribute("aria-invalid", "true")

    await name.fill("Casey Tester")
    await email.fill("casey@")
    await message.fill("Hello")
    await page.getByRole("button", { name: "Send message" }).click()
    await expect(page.getByText("Enter your name")).toBeHidden()
    await expect(page.getByText("Write your message")).toBeHidden()
    await expect(page.getByText("Enter a valid email address")).toBeVisible()
    await expect(email).toHaveAttribute("aria-invalid", "true")

    await message.fill("x".repeat(5001))
    await page.getByRole("button", { name: "Send message" }).click()
    await expect(page.getByText("Keep it under 5,000 characters")).toBeVisible()

    await expect(page.getByRole("heading", { name: "Message sent." })).toBeHidden()
    expect(sent).toEqual([])
  })
})
