import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { useTranslations } from "use-intl"
import { PlayGlyph } from "./parts"
import { whenPageIdle } from "./use-page-idle"

// The dialog, with Base UI's focus trap, scroll lock and portal, arrives once the page is idle, or on the first click if
// that comes sooner, so the first view doesn't download it.
const FilmDialog = lazy(() => import("./film-dialog").then(({ FilmDialog: dialog }) => ({ default: dialog })))

// The button that plays the ad, in a dialog (./film-dialog).
export function Film({ className }: { className?: string }) {
  const t = useTranslations("marketing.film")
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [wanted, setWanted] = useState(false)
  useEffect(() => whenPageIdle(() => setWanted(true)), [])
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setWanted(true)
          setOpen(true)
        }}
        className={className}
      >
        <PlayGlyph className="size-3.5 rtl:-scale-x-100" />
        {t("watch")}
      </button>
      {wanted && (
        <Suspense>
          <FilmDialog open={open} onOpenChange={setOpen} returnTo={button} />
        </Suspense>
      )}
    </>
  )
}
