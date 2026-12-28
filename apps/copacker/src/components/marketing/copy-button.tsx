import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { focusLine } from "./site-styles"

// A copy button that says when it worked. Whoever holds the clipboard says when it's `copied`. "Copied" is announced
// from beside the button, so the button keeps its name, which says what it copies.
export function CopyButton({
  label,
  copied,
  onCopy,
  className
}: {
  label: string
  copied: boolean
  onCopy: () => void
  className?: string
}) {
  const t = useTranslations("marketing.copyButton")
  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={onCopy}
        className={cn(
          "min-h-11 rounded-xl bg-[#393c40] px-4 text-base font-medium whitespace-nowrap text-white transition-colors hover:bg-[#4a4d52]",
          focusLine,
          className
        )}
      >
        {copied ? t("copied") : t("copy")}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? t("copied") : ""}
      </span>
    </>
  )
}
