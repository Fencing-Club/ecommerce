import { createElement } from "preact"
import { useState } from "preact/hooks"
import type { Translate } from "../../../shared/translate"
// Pieces the Trust signals page draws in several places: a signal's icon, its sentence with store values marked, and
// a place's signals as a shopper sees them.
import type { ShownSignal, StoreValues, TrustSignalIcon } from "../../../shared/trustSignals"
import { isTrustSignalValue } from "../../../shared/trustSignals"
import { iconShapes } from "./icons"

/** A signal's Lucide icon, drawn in the text color. Decorative: the sentence beside it says what it means. */
export function SignalIcon({ icon, size = 20 }: { icon: TrustSignalIcon; size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      // Block, so the line box doesn't add space under it, and the stroke as CSS, which Preact passes as written.
      style={{ display: "block", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }}
      aria-hidden="true"
    >
      {iconShapes[icon].map(([element, attributes], index) => createElement(element, { key: index, ...attributes }))}
    </svg>
  )
}

/** A signal's icon in a tile, as rows and the preview show it. No icon leaves the tile empty, so rows stay aligned. */
export function IconTile({ icon }: { icon: TrustSignalIcon | null }) {
  return (
    <s-box
      background="subdued"
      borderRadius="base"
      padding="small-200"
      inlineSize="36px"
      blockSize="36px"
      accessibilityVisibility="hidden"
    >
      {icon ? <SignalIcon icon={icon} /> : null}
    </s-box>
  )
}

/**
 * A sentence with each store value shown as a chip: its amount where `values` has one, or its name where it isn't set,
 * so staff see at a glance which words come from the store.
 */
export function Sentence({
  text,
  values,
  valueName,
  color
}: {
  text: string
  values: StoreValues
  valueName: (value: string) => string
  color?: "subdued"
}) {
  const parts = text.split(/(\{[a-z0-9_]+\})/)
  return (
    <span className={color ? "trust-detail" : "trust-name"}>
      {parts.map((part, index) => {
        const name = /^\{([a-z0-9_]+)\}$/.exec(part)?.[1]
        if (name === undefined || !isTrustSignalValue(name)) {
          return part
        }
        if (values[name] !== undefined) {
          return values[name]
        }
        return (
          <s-chip key={index} color="subdued">
            {valueName(name)}
          </s-chip>
        )
      })}
    </span>
  )
}

/** A place's signals as a shopper sees them: icon, sentence and detail, in the list's order. */
export function ShownSignals({ signals }: { signals: readonly ShownSignal[] }) {
  return (
    <s-stack gap="small-200">
      {signals.map((signal) => (
        <s-grid key={signal.id} gridTemplateColumns="auto 1fr" gap="small-200" alignItems="start">
          <s-box accessibilityVisibility="hidden">{signal.icon ? <SignalIcon icon={signal.icon} /> : null}</s-box>
          <s-stack gap="small-500">
            <s-text type="strong">
              {signal.link ? <span style={{ textDecoration: "underline" }}>{signal.text}</span> : signal.text}
            </s-text>
            {signal.detail ? <s-text color="subdued">{signal.detail}</s-text> : null}
          </s-stack>
        </s-grid>
      ))}
    </s-stack>
  )
}

export type SaveFailure = "failed" | "stale" | "denied" | "invalid" | "tooLarge"

/** A failed save. When someone else saved first, Reload loads their list. */
export function SaveFailedBanner({
  t,
  error,
  heading,
  onReload,
  onRetry,
  draft
}: {
  t: Translate
  error: SaveFailure
  heading: string
  onRetry?(): void
  draft?: unknown
  onReload(): void
}) {
  const [failed, fail] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(draft, null, 2))
      onReload()
    } catch {
      fail(true)
    }
  }
  return (
    <s-banner
      tone={error === "failed" || error === "invalid" ? "critical" : "warning"}
      heading={error === "stale" ? t("dynamic.stale") : heading}
    >
      {failed ? t("dynamic.clipboard") : t("saveFailed." + error)}
      {error === "failed" && onRetry ? (
        <s-button slot="secondary-actions" onClick={onRetry}>
          {t("dynamic.retry")}
        </s-button>
      ) : null}
      {error === "stale" ? (
        <s-button
          slot="secondary-actions"
          onClick={() => {
            if (draft) {
              void copy()
            } else {
              onReload()
            }
          }}
        >
          {t(draft ? "dynamic.copy" : "saveFailed.reload")}
        </s-button>
      ) : null}
    </s-banner>
  )
}
