/** Explicit Liquid assignments keep the preview, saved HTML and email delivery on the same colors. */
export type ColorPair = { background: string; foreground: string }
export type EmailColors = { light: ColorPair; dark: ColorPair }

export type StoreBrand = {
  logo?: string
  primary?: ColorPair
  palette: ColorPair[]
  unavailable: boolean
  rejectedColors: boolean
  checkedAt: number
}

export const hexColor = /^#[a-f\d]{6}$/i

function luminance(color: string) {
  const linear = (i: number) => {
    const value = Number.parseInt(color.slice(i, i + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return linear(1) * 0.2126 + linear(3) * 0.7152 + linear(5) * 0.0722
}

export function readableColors({ background, foreground }: ColorPair) {
  if (!hexColor.test(background) || !hexColor.test(foreground)) {
    return false
  }
  const a = luminance(background)
  const b = luminance(foreground)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5
}

export function colorAssignments({ light, dark }: EmailColors) {
  return `{% assign email_button = '${light.background}' %}
{% assign email_button_text = '${light.foreground}' %}
{% assign email_dark_button = '${dark.background}' %}
{% assign email_dark_button_text = '${dark.foreground}' %}`
}

// Match just the editor's variables. Other colors in merchant HTML, images and text are independent.
const block =
  /{%\s*assign email_button\s*=\s*['"](#\w{6})['"]\s*%}\s*{%\s*assign email_button_text\s*=\s*['"](#\w{6})['"]\s*%}\s*{%\s*assign email_dark_button\s*=\s*['"](#\w{6})['"]\s*%}\s*{%\s*assign email_dark_button_text\s*=\s*['"](#\w{6})['"]\s*%}/

export function readEmailColors(html: string): EmailColors | undefined {
  const match = block.exec(html)
  if (!match) {
    return
  }
  return {
    light: { background: match[1], foreground: match[2] },
    dark: { background: match[3], foreground: match[4] }
  }
}

export function withEmailColors(html: string, colors: EmailColors) {
  return html.replace(block, () => colorAssignments(colors))
}

// Persist only deliberate changes to the editor's button colors. Merchant HTML outside this block is untouched.
function modeBlock(colors: EmailColors, mode: keyof EmailColors) {
  const lines = colorAssignments(colors).split("\n")
  return (mode === "light" ? lines.slice(0, 2) : lines.slice(2)).join("\n")
}
const marker = (mode: keyof EmailColors) => "{% comment %}store-button-" + mode + "{% endcomment %}"

export function storeTemplateColors(html: string, base: string) {
  const colors = readEmailColors(html)
  const defaults = readEmailColors(base)
  if (!colors || !defaults) {
    return html
  }
  return html.replace(block, () =>
    (["light", "dark"] as const)
      .map((mode) => {
        const selected = modeBlock(colors, mode)
        return selected === modeBlock(defaults, mode) ? marker(mode) : selected
      })
      .join("\n")
  )
}

export function resolveTemplateColors(html: string, base: string) {
  const defaults = readEmailColors(base)
  if (!defaults) {
    return html
  }
  return html
    .replace(marker("light"), modeBlock(defaults, "light"))
    .replace(marker("dark"), modeBlock(defaults, "dark"))
}
