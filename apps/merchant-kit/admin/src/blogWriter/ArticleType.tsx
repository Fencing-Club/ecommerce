import { postFormats, isPostFormat, type FormatChoice } from "../../../shared/blogWriter"
import type { Tools } from "./workspace"

type Props = { disabled?: boolean; t: Tools["t"]; value: FormatChoice; change: (value: FormatChoice) => void }
export function ArticleType({ t, value, change, disabled }: Props) {
  return (
    <>
      <s-select
        disabled={disabled}
        label={t("format")}
        value={value.format ?? "any"}
        onChange={(e) => {
          const format = e.currentTarget.value
          if (isPostFormat(format)) {
            change({ format, customFormat: undefined })
          }
        }}
      >
        {postFormats.map((key) => (
          <s-option key={key} value={key}>
            {t("formats." + key)}
          </s-option>
        ))}
      </s-select>
      {value.format === "custom" && (
        <s-text-area
          disabled={disabled}
          label={t("customFormat")}
          value={value.customFormat ?? ""}
          maxLength={500}
          required
          onInput={(e) => change({ format: "custom", customFormat: e.currentTarget.value })}
        />
      )}
    </>
  )
}
