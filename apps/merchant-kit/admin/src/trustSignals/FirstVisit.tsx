// The Trust signals page before the store has any: suggestions made from its own values, which staff add in one step,
// or a blank signal. See docs/trust-signals-page.md#first-visit.
import { useState } from "preact/hooks"
import { fillValues, type StoreValues } from "../../../shared/trustSignals"
import type { T } from "./copy"
import { valueLink } from "./ListSections"
import { IconTile } from "./SignalParts"
import { checkedSuggestions, type Suggestion, suggestions, type ValuesSet } from "./signalRules"

type Props = {
  t: T
  set: ValuesSet
  values: StoreValues
  saving: boolean
  onAdd(keys: Suggestion["key"][]): void
  onScratch(): void
}

/** Each suggestion's messages under `first`: where its value comes from, and its wording while that value isn't set. */
const copy: Record<Suggestion["key"], { source: string; unset: string; needs: string; setIt: string }> = {
  shipping: {
    source: "fromShipping",
    unset: "shippingUnset",
    needs: "shippingNeeds",
    setIt: "setShipping"
  },
  returns: {
    source: "fromReturns",
    unset: "returnsUnset",
    needs: "returnsNeeds",
    setIt: "setReturns"
  },
  secure: {
    source: "secureDetail",
    unset: "secureDetail",
    needs: "secureDetail",
    setIt: "secureDetail"
  },
  email: { source: "fromStore", unset: "emailUnset", needs: "emailNeeds", setIt: "setEmail" }
}

export function FirstVisit({ t, set, values, saving, onAdd, onScratch }: Props) {
  const [chosen, setChosen] = useState(() => checkedSuggestions(set))
  const toggle = (key: Suggestion["key"], on: boolean) =>
    setChosen((current) => (on ? [...current, key] : current.filter((each) => each !== key)))

  return (
    <>
      <s-section heading={t("first.heading")}>
        <s-stack gap="base">
          <s-paragraph>{t("first.body")}</s-paragraph>
          <s-stack gap="small-300">
            <s-heading>{t("first.suggested")}</s-heading>
            {suggestions.map((suggestion) => {
              const { key, icon, text } = suggestion
              const ready = suggestion.needs === undefined || set[suggestion.needs]
              const sentence = ready ? (fillValues(text, values) ?? text) : t(`first.${copy[key].unset}`)
              return (
                // A click anywhere on the row ticks its box, as a label would; the box and the link keep their own. The
                // box is the keyboard's way in, so the row's click needs no key handler or role of its own.
                // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
                <div
                  key={key}
                  style={{ cursor: "pointer" }}
                  onClick={(event) => {
                    if (event.target instanceof Element && !event.target.closest("s-checkbox, s-link")) {
                      toggle(key, !chosen.includes(key))
                    }
                  }}
                >
                  <s-grid gridTemplateColumns="auto auto 1fr" gap="small-300" alignItems="center">
                    <s-checkbox
                      label={sentence}
                      labelAccessibilityVisibility="exclusive"
                      checked={chosen.includes(key)}
                      onChange={(event) => toggle(key, event.currentTarget.checked)}
                    />
                    <IconTile icon={icon} />
                    <s-stack gap="small-500">
                      <s-text type="strong">{sentence}</s-text>
                      {ready ? (
                        <s-text color="subdued">{t(`first.${copy[key].source}`)}</s-text>
                      ) : (
                        <s-text color="subdued">
                          {t(`first.${copy[key].needs}`)}{" "}
                          {suggestion.needs ? (
                            <s-link href={valueLink(suggestion.needs)}>{t(`first.${copy[key].setIt}`)}</s-link>
                          ) : null}
                        </s-text>
                      )}
                    </s-stack>
                  </s-grid>
                </div>
              )
            })}
          </s-stack>
          <s-text color="subdued">{t("first.help")}</s-text>
          <s-stack direction="inline" gap="small-200" justifyContent="end">
            <s-button onClick={onScratch}>{t("first.scratch")}</s-button>
            <s-button
              variant="primary"
              disabled={chosen.length === 0}
              loading={saving}
              onClick={() => onAdd(suggestions.filter(({ key }) => chosen.includes(key)).map(({ key }) => key))}
            >
              {chosen.length === 0 ? t("first.addNone") : t("first.addSome", { count: chosen.length })}
            </s-button>
          </s-stack>
        </s-stack>
      </s-section>

      <s-section heading={t("first.howHeading")}>
        <s-ordered-list>
          <s-list-item>{t("first.how1")}</s-list-item>
          <s-list-item>{t("first.how2")}</s-list-item>
          <s-list-item>{t("first.how3")}</s-list-item>
        </s-ordered-list>
      </s-section>
    </>
  )
}
