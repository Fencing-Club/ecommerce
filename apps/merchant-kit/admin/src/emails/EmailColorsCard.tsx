import { type ColorPair, hexColor, readableColors, readEmailColors, withEmailColors } from "../../../shared/emailColors"
import type { Translate } from "../../../shared/translate"
import type { LoadedTemplate } from "./emailsApi"
import { SegmentedTabs } from "./SegmentedTabs"

type Props = {
  t: Translate
  html: string
  original: string
  brand: LoadedTemplate["brandStatus"]
  dark: boolean
  onDark(dark: boolean): void
  onChange(html: string): void
  disabled: boolean
}

export function EmailColorsCard({ t, html, original, brand, dark, onDark, onChange, disabled }: Props) {
  const colors = readEmailColors(html)
  const defaults = readEmailColors(original)
  if (!defaults) {
    return null
  }
  const mode = dark ? "dark" : "light"
  const pair = colors?.[mode]
  const changed =
    pair && (pair.background !== defaults[mode].background || pair.foreground !== defaults[mode].foreground)
  const apply = (selection: ColorPair) => {
    if (colors && !disabled) {
      onChange(withEmailColors(html, { ...colors, [mode]: selection }))
    }
  }
  const update = (key: keyof ColorPair, value: string) => {
    if (pair && hexColor.test(value)) {
      apply({ ...pair, [key]: value.toLowerCase() })
    }
  }
  return (
    <s-section padding="none" accessibilityLabel={t("emails.colors.heading")}>
      <s-box padding="base">
        <s-stack gap="base">
          <s-stack direction="inline" alignItems="center" justifyContent="space-between" gap="small">
            <s-heading>{t("emails.colors.heading")}</s-heading>
            {pair && (
              <SegmentedTabs
                label={t("emails.colors.mode")}
                selected={mode}
                onSelect={(value) => onDark(value === "dark")}
                tabs={[
                  { id: "light", label: t("emails.colors.light") },
                  { id: "dark", label: t("emails.colors.dark") }
                ]}
              />
            )}
          </s-stack>
          {pair ? (
            <>
              <s-grid gridTemplateColumns="repeat(2, minmax(0, 1fr))" gap="base">
                {(["background", "foreground"] as const).map((key) => (
                  <s-color-field
                    key={key}
                    label={t(`emails.colors.${key}`)}
                    value={pair[key]}
                    disabled={disabled}
                    onInput={(event) => update(key, event.currentTarget.value)}
                    onChange={(event) => {
                      if (!hexColor.test(event.currentTarget.value)) {
                        event.currentTarget.value = pair[key]
                      } else {
                        update(key, event.currentTarget.value)
                      }
                    }}
                  />
                ))}
              </s-grid>
              <div aria-live="polite">
                {!readableColors(pair) && <s-text tone="critical">{t("emails.editor.problems.contrast")}</s-text>}
              </div>
              {brand?.palette?.length ? (
                <s-stack direction="inline" gap="small" alignItems="center">
                  <s-text color="subdued">{t("emails.colors.palette")}</s-text>
                  {brand.palette.map((preset) => (
                    <s-clickable
                      key={preset.background + preset.foreground}
                      accessibilityLabel={t("emails.colors.choose", preset)}
                      disabled={disabled}
                      onClick={() => apply(preset)}
                    >
                      <span
                        className="email-color-sample"
                        style={{ backgroundColor: preset.background, color: preset.foreground }}
                      >
                        Aa
                      </span>
                    </s-clickable>
                  ))}
                </s-stack>
              ) : null}
              <s-stack direction="inline" gap="small" justifyContent="space-between" alignItems="center">
                <s-text color="subdued">{changed ? t("emails.colors.custom") : brand?.colors}</s-text>
                <s-button variant="tertiary" disabled={!changed || disabled} onClick={() => apply(defaults[mode])}>
                  {t("emails.colors.reset")}
                </s-button>
              </s-stack>
            </>
          ) : (
            <s-paragraph>{t("emails.colors.manual")}</s-paragraph>
          )}
        </s-stack>
      </s-box>
    </s-section>
  )
}
