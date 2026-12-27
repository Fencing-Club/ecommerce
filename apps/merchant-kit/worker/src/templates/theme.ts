import { colorAssignments } from "../../../shared/emailColors"
import type { EmailIdentity } from "../../../shared/sender"

const neutral = {
  light: { background: "#1a2025", foreground: "#ffffff" },
  dark: { background: "#ffffff", foreground: "#17191c" }
}

// Generate both dark-mode selectors from the same rules. Inline styles remain the light-mode fallback.
const darkRules = [
  ["body", "background-color:#17191c !important;color:#ffffff !important"],
  [".surface", "background-color:#17191c !important"],
  [".card", "background-color:#222529 !important"],
  [".foot", "background-color:#1e2023 !important"],
  [".ink", "color:#ffffff !important"],
  [".muted", "color:#c0c2c5 !important"],
  [".divider", "border-color:#41454b !important"],
  [".button", "background-color:{{ email_dark_button }} !important;color:{{ email_dark_button_text }} !important"],
  [".photo", "background-color:#ffffff !important"]
]
const darkStyles = `@media (prefers-color-scheme:dark) {
${darkRules.map(([selector, rule]) => `  ${selector} { ${rule}; }`).join("\n")}
}
${darkRules.map(([selector, rule]) => `[data-ogsb] ${selector}, [data-ogsc] ${selector} { ${rule}; }`).join("\n")}`

export function customerTheme(identity: EmailIdentity) {
  const { background, foreground } = identity
  const brand = background && foreground ? { background, foreground } : undefined
  const colors = brand ? { light: brand, dark: brand } : neutral
  const head = `<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
${colorAssignments(colors)}
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  ${darkStyles}
</style>`
  const links = [
    ["Contact us", identity.contact],
    ["Privacy policy", identity.privacy]
  ]
    .map(([label, path]) =>
      path
        ? `<a class="ink" href="{{ shop.url }}${path}" style="display:inline-block;margin:0 9px;color:inherit;text-decoration:underline;font:500 14px/44px Arial,sans-serif">${label}</a>`
        : ""
    )
    .join("")
  return {
    head,
    links,
    copyright: `<p class="muted" style="text-align:center;color:#707070;font:12px/18px Arial,sans-serif;margin:32px 0 20px">© {{ email_year }} {{ shop.name }}</p>`,
    logo: `{% if email_logo %}<img width="40" alt="" src="{{ email_logo }}" style="vertical-align:middle;width:40px;height:auto;margin-right:10px;padding:4px;border-radius:6px;background-color:#ffffff;border:0">{% endif %}`,
    button: "background-color:{{ email_button }};color:{{ email_button_text }}",
    identity
  }
}

export type CustomerTheme = ReturnType<typeof customerTheme>
