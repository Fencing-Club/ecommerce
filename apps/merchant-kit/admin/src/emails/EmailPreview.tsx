// The email editor's preview: the data it renders with, Desktop and Phone widths, dark mode, the inbox's From, To and
// Subject, and the email itself in a sandboxed frame that grows with it. See docs/emails.md.
import { useEffect, useRef, useState } from "preact/hooks"
import type { Translate } from "../../../shared/translate"
import type { EditorKind } from "./emailKinds"
import type { RecentSource, Rendered } from "./emailsApi"
import { previewDocument } from "./preview"
import { SegmentedTabs } from "./SegmentedTabs"

export type Device = "desktop" | "phone"

/** The select's value that opens the product picker rather than choosing data. */
const pickValue = "pick"

type Props = {
  t: Translate
  kind: EditorKind
  recent: readonly RecentSource[]
  /** The product staff picked to preview with, if any. */
  picked: RecentSource | undefined
  source: string
  onSource(source: string): void
  onPick(): void
  rendered: Rendered | undefined
  /** Whether the draft has a problem, so the preview shows the last version without one. */
  paused: boolean
  failed: boolean
  onRetry(): void
  device: Device
  onDevice(device: Device): void
  dark: boolean
  onDark(dark: boolean): void
  /** Keeps the frame no taller than the screen beside the editor, rather than as tall as the email. */
  capHeight: boolean
}

/** The email in a frame as tall as its content. The frame runs no scripts; links open in a new tab. */
export function EmailFrame({ t, html, dark, capHeight }: Pick<Props, "t" | "dark" | "capHeight"> & { html: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(480)

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) {
      return
    }
    let observer: ResizeObserver | undefined
    const measure = () => {
      const root = frame.contentDocument?.documentElement
      if (root) {
        setHeight(root.scrollHeight)
      }
    }
    const watch = () => {
      measure()
      observer?.disconnect()
      const body = frame.contentDocument?.body
      if (body) {
        observer = new ResizeObserver(measure)
        observer.observe(body)
      }
    }
    frame.addEventListener("load", watch)
    watch()
    return () => {
      frame.removeEventListener("load", watch)
      observer?.disconnect()
    }
  }, [])

  return (
    <iframe
      ref={frameRef}
      className="email-preview__frame"
      title={t("emails.editor.preview.frame")}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={previewDocument(html)}
      style={{
        blockSize: capHeight ? `min(${height}px, calc(100vh - 260px))` : `${height}px`,
        colorScheme: dark ? "dark" : "light"
      }}
    />
  )
}

export function EmailPreview(props: Props) {
  const { t, kind, recent, picked, source, onSource, onPick, rendered, paused, failed, onRetry } = props
  const { device, onDevice, dark, onDark } = props
  const words = `emails.kinds.${kind.kind}`

  return (
    <s-section padding="none" accessibilityLabel={t("emails.editor.preview.heading")}>
      <s-box padding="base">
        <s-stack direction="inline" justifyContent="space-between" alignItems="center" gap="small">
          <s-heading>{t("emails.editor.preview.heading")}</s-heading>
          <s-stack direction="inline" alignItems="center" gap="small">
            <s-select
              label={t("emails.editor.preview.source")}
              labelAccessibilityVisibility="exclusive"
              value={source}
              onChange={(event) => {
                const { value } = event.currentTarget
                if (value === pickValue) {
                  onPick()
                } else {
                  onSource(value)
                }
              }}
            >
              <s-option-group label={t("emails.editor.preview.samples")}>
                {kind.samples.map((sample) => (
                  <s-option key={sample} value={sample}>
                    {t(`${words}.samples.${sample}`)}
                  </s-option>
                ))}
              </s-option-group>
              {recent.length > 0 ? (
                <s-option-group label={t(`${words}.recent`)}>
                  {recent.map((item) => (
                    <s-option key={item.id} value={item.id}>
                      {item.label}
                    </s-option>
                  ))}
                </s-option-group>
              ) : null}
              {kind.pick ? (
                <s-option-group label={t(`emails.editor.preview.pick.${kind.pick}.group`)}>
                  {picked ? <s-option value={picked.id}>{picked.label}</s-option> : null}
                  <s-option value={pickValue}>
                    {t(`emails.editor.preview.pick.${kind.pick}.${picked ? "another" : "choose"}`)}
                  </s-option>
                </s-option-group>
              ) : null}
            </s-select>
            <SegmentedTabs
              label={t("emails.editor.preview.size")}
              selected={device}
              onSelect={onDevice}
              tabs={[
                {
                  id: "desktop",
                  label: t("emails.editor.preview.desktop"),
                  icon: "desktop"
                },
                { id: "phone", label: t("emails.editor.preview.phone"), icon: "mobile" }
              ]}
            />
            <s-press-button
              icon="moon"
              pressed={dark}
              accessibilityLabel={t("emails.editor.preview.dark")}
              onClick={() => onDark(!dark)}
            />
          </s-stack>
        </s-stack>
      </s-box>

      {paused ? (
        <s-box paddingInline="base" paddingBlockEnd="base">
          <s-banner tone="warning">
            {t(rendered ? "emails.editor.preview.paused" : "emails.editor.preview.correctDraft")}
          </s-banner>
        </s-box>
      ) : null}
      {failed ? (
        <s-box paddingInline="base" paddingBlockEnd="base">
          <s-banner tone="critical" heading={t("emails.editor.preview.failed")}>
            <s-button slot="secondary-actions" onClick={onRetry}>
              {t("tryAgain")}
            </s-button>
          </s-banner>
        </s-box>
      ) : null}

      <s-divider />
      {rendered ? (
        <>
          <s-box padding="base">
            <s-grid gridTemplateColumns="auto minmax(0, 1fr)" columnGap="large" rowGap="small-400">
              <s-text color="subdued">{t("emails.editor.preview.from")}</s-text>
              <s-text>{rendered.from}</s-text>
              <s-text color="subdued">{t("settings.brand.reply")}</s-text>
              <s-text>{rendered.replyTo || t("settings.delivery.senderReply")}</s-text>
              <s-text color="subdued">{t("emails.editor.preview.to")}</s-text>
              <s-text>{rendered.to}</s-text>
              <s-text color="subdued">{t("emails.editor.preview.subject")}</s-text>
              <s-text type="strong">{rendered.subject}</s-text>
            </s-grid>
          </s-box>
          <div className="email-preview__stage" data-device={device}>
            <EmailFrame t={t} html={rendered.html} dark={dark} capHeight={props.capHeight} />
          </div>
        </>
      ) : null}
      {!rendered && !paused && !failed && (
        <s-box padding="large">
          <s-stack alignItems="center">
            <s-spinner accessibilityLabel={t("emails.editor.preview.loading")} />
          </s-stack>
        </s-box>
      )}
    </s-section>
  )
}
