import type { ComponentChildren } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import type { AdminQuery } from "../../../shared/adminApi"
import type { Translate } from "../../../shared/translate"
import {
  expressionPattern,
  calculatedPaths,
  shopifyPaths,
  supportedPath,
  variableName,
  invalidExpression
} from "../../../shared/trustBindings"
import {
  type TrustSignal,
  type StoreValues,
  isTrustSignalValue,
  fillValues,
  maxTextLength,
  maxDetailLength
} from "../../../shared/trustSignals"
import { SectionSwitcher } from "../SectionSwitcher"
import { fields, liquidPath, type FieldSource } from "./sources"

type Field = "text" | "detail"
type Props = {
  children?: ComponentChildren
  draft: TrustSignal
  update(changes: Partial<TrustSignal>): void
  t: Translate
  query: AdminQuery
  sample: StoreValues
  error(field: Field): string | undefined
}
const inputId = (field: Field) => "trust-signal-" + field
function label(t: Translate, path: string) {
  const key = variableName(path)
  if (isTrustSignalValue(key)) {
    return t("values." + key)
  }
  if (path.endsWith(".value")) {
    return path.split(".").at(-2) ?? path
  }
  return t("dynamic.paths." + path.replaceAll(".", "_"))
}
/** Mirror the exact input, including whitespace. Highlight expressions without adding markup to the editable text. */
function highlight(text: string) {
  return text.split(/(\{\{[^{}]*\}\}|\{[^{}]*\})/g).map((piece, index) =>
    index % 2 ? (
      <mark key={index} className={invalidExpression(piece, isTrustSignalValue) ? "trust-invalid" : undefined}>
        {piece}
      </mark>
    ) : (
      piece
    )
  )
}
const braces = (path: string) => "{{ " + path + " }}"
export function Bindings({ draft, update, sample, t, query, error, children }: Props) {
  const [mode, select] = useState("visual")
  const [source, switchSource] = useState("kit")
  const [filter, search] = useState("")
  const [field, target] = useState<Field>("text")
  const [catalog, browse] = useState(false)
  const [variant, setVariant] = useState(false)
  const [page, go] = useState(0)
  const [rows, setRows] = useState<FieldSource[] | null>()
  const [retry, setRetry] = useState(0)
  const modal = useRef<HTMLElementTagNameMap["s-modal"]>(null)
  const rangeRef = useRef<{ field: Field; start: number; end: number }>()
  const pendingRef = useRef<number>()
  useEffect(() => {
    if (!catalog) {
      return
    }
    let current = true
    setRows(undefined)
    fields(query, variant)
      .then((list) => {
        if (current) {
          setRows(list)
        }
      })
      .catch(() => {
        if (current) {
          setRows(null)
        }
      })
    return () => {
      current = false
    }
  }, [catalog, query, variant, retry])
  const restore = () => {
    const cursor = pendingRef.current
    if (cursor === undefined) {
      return
    }
    pendingRef.current = undefined
    requestAnimationFrame(() => {
      const inputs = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        "#" + inputId(field) + " :is(input,textarea)"
      )
      const element = [...inputs].reverse().find((input) => Number(input.dataset.start) <= cursor)
      if (element) {
        const offset = cursor - Number(element.dataset.start)
        element.focus()
        element.setSelectionRange(offset, offset)
      }
    })
  }
  const show = (which: Field) => {
    target(which)
    search("")
    browse(false)
    switchSource("kit")
    go(0)
    modal.current?.showOverlay()
  }
  const insert = (path: string) => {
    const text = draft[field]
    const cursor =
      rangeRef.current?.field === field && rangeRef.current.end <= text.length
        ? rangeRef.current
        : { start: text.length, end: text.length }
    const token = braces(path)
    update({ [field]: text.slice(0, cursor.start) + token + text.slice(cursor.end) })
    pendingRef.current = cursor.start + token.length
    modal.current?.hideOverlay()
  }
  const line = (key: Field) => {
    const title = t(key === "text" ? "edit.sentence" : "edit.detail")
    const text = draft[key]
    const maximum = key === "text" ? maxTextLength : maxDetailLength
    const matches =
      mode === "visual"
        ? [...text.matchAll(expressionPattern)].filter((m) => (m[1] ? supportedPath(m[1]) : isTrustSignalValue(m[2])))
        : []
    const part = (start: number, end: number, index: number) => {
      const value = text.slice(start, end)
      const remember = (input: HTMLInputElement | HTMLTextAreaElement) => {
        rangeRef.current = {
          field: key,
          start: start + (input.selectionStart ?? 0),
          end: start + (input.selectionEnd ?? 0)
        }
      }
      if (mode === "liquid") {
        return (
          <div className="trust-source-code">
            <div aria-hidden="true">
              {highlight(value)}
              {"\u200b"}
            </div>
            <textarea
              rows={1}
              data-start={0}
              value={value}
              maxLength={maximum}
              aria-label={title}
              aria-invalid={!!problem}
              aria-describedby={problem ? inputId(key) + "-error" : undefined}
              {...{ spellcheck: false }}
              autoCapitalize="off"
              autoComplete="off"
              onSelect={(e) => remember(e.currentTarget)}
              onBlur={(e) => remember(e.currentTarget)}
              onInput={(e) => update({ [key]: e.currentTarget.value })}
            />
          </div>
        )
      }
      return (
        <input
          key={"input" + index}
          data-start={start}
          aria-label={index === 0 ? title : t("dynamic.segment", { field: title, index: index + 1 })}
          value={value}
          maxLength={Math.max(value.length, maximum - text.length + value.length)}
          aria-invalid={!!problem}
          aria-describedby={problem ? inputId(key) + "-error" : undefined}
          onSelect={(e) => remember(e.currentTarget)}
          onBlur={(e) => remember(e.currentTarget)}
          onInput={(e) => update({ [key]: text.slice(0, start) + e.currentTarget.value + text.slice(end) })}
        />
      )
    }
    const end = (index: number) => (index === 0 ? 0 : matches[index - 1].index + matches[index - 1][0].length)
    const resolved = fillValues(text, sample)
    const filterName = /\{\{[^{}]*?\|\s*([\w-]+)/.exec(text)?.[1]
    const problem = filterName
      ? t("dynamic.unsupportedFilter", { filter: filterName })
      : (error(key) ?? (invalidExpression(text, isTrustSignalValue) ? t("dynamic.expression") : undefined))
    return (
      <div className="trust-field" key={key}>
        <div className="trust-toolbar">
          <span>{title}</span>
          <s-link
            accessibilityLabel={t(key === "text" ? "edit.insertValueText" : "edit.insertValueDetail")}
            onClick={() => show(key)}
          >
            {t("edit.insertValue")}
          </s-link>
        </div>
        <fieldset id={inputId(key)} className={"trust-expression trust-" + mode} tabIndex={-1} aria-label={title}>
          {matches.map((match, index) => {
            const name = label(t, match[1] ?? match[2])
            return (
              <>
                {part(end(index), match.index, index)}
                <button
                  className="trust-token"
                  type="button"
                  title={match[0]}
                  aria-label={t("dynamic.remove", { name })}
                  onClick={() => {
                    update({ [key]: text.slice(0, match.index) + text.slice(end(index + 1)) })
                    rangeRef.current = undefined
                  }}
                >
                  <span aria-hidden="true" className="trust-braces">
                    {"{}"}
                  </span>
                  {name}
                  <s-icon type="x" size="small" />
                </button>
              </>
            )
          })}
          {part(end(matches.length), text.length, matches.length)}
        </fieldset>
        {problem ? (
          <div role="alert" id={inputId(key) + "-error"} className="trust-field-error">
            <s-icon type="alert-circle" tone="critical" size="small" />
            <span>{problem}</span>
            {/\{\{[^{}]*\|/.test(text) ? (
              <span className="trust-filter-fix">
                <s-link
                  onClick={() => update({ [key]: text.replace(/(\{\{ *[a-zA-Z0-9_.]+) *\|[^{}]*\}\}/g, "$1 }}") })}
                >
                  {t("dynamic.removeFilter")}
                </s-link>
              </span>
            ) : null}
          </div>
        ) : null}
        {mode === "liquid" && text && !problem ? (
          <s-text color="subdued">{resolved || t("dynamic.unavailable")}</s-text>
        ) : null}
      </div>
    )
  }
  const term = filter.trim().toLowerCase()
  const filtered = (rows ?? []).filter((r) => (r.name + " " + r.namespace + "." + r.key).toLowerCase().includes(term))
  const matches = (paths: readonly string[]) =>
    paths
      .map((path) => ({ path, name: label(t, path) }))
      .filter((row) => (row.path + " " + row.name).toLowerCase().includes(term))
  const availableGroups =
    source === "kit"
      ? [
          { heading: "shippingValues", items: matches(calculatedPaths.slice(0, 4)) },
          { heading: "pickupValues", items: matches(calculatedPaths.slice(4, 6)) },
          { heading: "storeValues", items: matches(calculatedPaths.slice(6)) }
        ]
      : [
          { heading: "productValues", items: matches(shopifyPaths.filter((path) => path.startsWith("product."))) },
          { heading: "shopValues", items: matches(shopifyPaths.filter((path) => !path.startsWith("product."))) }
        ]
  const groups = catalog
    ? [
        {
          heading: "",
          items: filtered
            .slice(page * 8, page * 8 + 8)
            .map((item) => ({ path: liquidPath(item, variant), name: item.name }))
        }
      ]
    : availableGroups
  return (
    <>
      <div className="trust-toolbar">
        <h2>{t("dynamic.message")}</h2>
        <SectionSwitcher
          label={t("dynamic.mode")}
          selectedLabel={(section) => t("dynamic.selected", { section })}
          options={["visual", "liquid"].map((id) => ({ id, label: t("dynamic." + id) }))}
          selected={mode}
          onSelect={select}
        />
      </div>
      {children}
      {mode === "liquid" ? <s-text color="subdued">{t("dynamic.syntax")}</s-text> : null}
      {line("text")}
      {line("detail")}
      <s-modal
        ref={modal}
        id="trust-insert"
        heading={t(catalog ? "dynamic.chooseField" : "edit.insertValue")}
        onAfterHide={restore}
      >
        <s-stack gap="base">
          <s-search-field
            label={t(catalog ? "dynamic.findField" : "dynamic.find")}
            value={filter}
            onInput={(e) => {
              search(e.currentTarget.value)
              go(0)
            }}
          />
          {catalog ? (
            <s-select
              label={t("dynamic.owner")}
              value={variant ? "variant" : "product"}
              onChange={(e) => {
                setVariant(e.currentTarget.value === "variant")
                go(0)
              }}
            >
              <s-option value="product">{t("dynamic.product")}</s-option>
              <s-option value="variant">{t("dynamic.variant")}</s-option>
            </s-select>
          ) : (
            <SectionSwitcher
              label={t("dynamic.source")}
              selectedLabel={(section) => t("dynamic.selected", { section })}
              options={["kit", "shopify"].map((id) => ({ id, label: t("dynamic." + id) }))}
              selected={source}
              onSelect={(id) => {
                switchSource(id)
              }}
            />
          )}
          {catalog && rows === null ? (
            <s-banner tone="warning" heading={t("dynamic.fieldsFailed")}>
              <s-button slot="secondary-actions" onClick={() => setRetry(retry + 1)}>
                {t("dynamic.retry")}
              </s-button>
            </s-banner>
          ) : null}
          {catalog && rows === undefined ? <s-spinner accessibilityLabel={t("dynamic.loading")} /> : null}
          <div className="trust-variables">
            {groups.map(({ heading, items }) =>
              items.length ? (
                <div key={heading}>
                  {heading ? <h3>{t("dynamic." + heading)}</h3> : null}
                  {items.map(({ name, path }) => {
                    const example = sample[variableName(path)]
                    return (
                      <div className="trust-variable" key={path}>
                        <div className="trust-variable-name">
                          <strong>{name}</strong>
                          <code>
                            {"{{ "}
                            {path.split(/(?<=[._])/).map((chunk, i) => (
                              <>
                                {i > 0 ? <wbr /> : null}
                                {chunk}
                              </>
                            ))}
                            {" }}"}
                          </code>
                        </div>
                        <span className={example ? "trust-example" : "trust-missing"}>
                          {example || t("dynamic.noSample")}
                        </span>
                        <span className="trust-insert-action">
                          <s-button
                            variant="tertiary"
                            accessibilityLabel={t("dynamic.insertLabel", { name })}
                            onClick={() => insert(path)}
                          >
                            {t("dynamic.insert")}
                          </s-button>
                        </span>
                      </div>
                    )
                  })}
                </div>
              ) : null
            )}
          </div>
          {!groups.some((group) => group.items.length) && (!catalog || rows) ? (
            <s-paragraph>{t("dynamic.none")}</s-paragraph>
          ) : null}
          {catalog ? (
            <div className="trust-toolbar">
              <s-button
                disabled={!page}
                onClick={() => {
                  go(page - 1)
                }}
              >
                {t("dynamic.previous")}
              </s-button>
              <span>{t("dynamic.count", { count: filtered.length })}</span>
              <s-button
                disabled={(page + 1) * 8 >= filtered.length}
                onClick={() => {
                  go(page + 1)
                }}
              >
                {t("dynamic.next")}
              </s-button>
            </div>
          ) : null}
          {source === "shopify" ? (
            <s-button
              icon={catalog ? "arrow-left" : "metafields"}
              onClick={() => {
                browse(!catalog)
                go(0)
                search("")
              }}
            >
              {t(catalog ? "dynamic.shopify" : "dynamic.chooseField")}
            </s-button>
          ) : null}
          <s-text color="subdued">{t(catalog ? "dynamic.fieldHelp" : "dynamic.supported")}</s-text>
        </s-stack>
        <s-button slot="secondary-actions" commandFor="trust-insert" command="--hide">
          {t("edit.cancel")}
        </s-button>
      </s-modal>
    </>
  )
}
