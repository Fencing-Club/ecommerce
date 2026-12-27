import { useId, useRef, useState } from "preact/hooks"
import {
  dayAt,
  expand,
  normalize,
  originalTag,
  purchaseTags,
  shippingTag,
  tagList,
  tagProblem,
  tagsForShipping,
  uniqueTags,
  type Settings
} from "../../../shared/orderMerge"
import { Card, Choice, TemplateInput } from "./ui"

export function TagInput({
  label,
  value,
  change,
  filter = false,
  hint
}: {
  label: string
  value: string
  change: (tags: string) => void
  filter?: boolean
  hint?: string
}) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState("")
  const tags = tagList(value)
  const issue = filter ? undefined : tagProblem(value)
  function commit(text: string) {
    const next = uniqueTags([...tags, ...text.split(/[,\r\n]/)])
    setDraft("")
    if (next.length !== tags.length) {
      change(next.join(", "))
    }
  }
  function remove(tag: string) {
    change(tags.filter((t) => normalize(t) !== normalize(tag)).join(", "))
    field.current?.focus()
  }
  return (
    <div className="template-field">
      <label htmlFor={id}>{label}</label>
      <div className="tag-field" data-invalid={!!issue}>
        {tags.map((tag) => (
          <button
            type="button"
            key={tag}
            className="chip"
            data-invalid={!filter && !!tagProblem(tag)}
            aria-label={"Remove " + tag}
            onClick={() => remove(tag)}
          >
            <span>{tag}</span>
            <span aria-hidden="true">×</span>
          </button>
        ))}
        <input
          id={id}
          ref={field}
          value={draft}
          autoComplete="off"
          aria-invalid={!!issue}
          aria-describedby={issue || hint ? id + "-info" : undefined}
          onInput={(e) => {
            const text = e.currentTarget.value
            if (text.includes(",")) {
              commit(text)
            } else {
              setDraft(text)
            }
          }}
          onPaste={(e) => {
            const text = e.clipboardData?.getData("text/plain")
            if (!text || !/[\n,\r]/.test(text)) {
              return
            }
            e.preventDefault()
            const el = e.currentTarget
            commit(draft.slice(0, el.selectionStart ?? 0) + text + draft.slice(el.selectionEnd ?? 0))
          }}
          onBlur={(e) => commit(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.isComposing) {
              return
            }
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault()
              commit(e.currentTarget.value)
            } else if (e.key === "Backspace" && !draft && tags.length) {
              e.preventDefault()
              change(tags.slice(0, -1).join(", "))
            } else if (e.key === "Escape") {
              setDraft("")
            }
          }}
        />
      </div>
      {issue ? (
        <p id={id + "-info"} className="tag-error" role="alert">
          {issue}
        </p>
      ) : (
        hint && (
          <p className="muted help" id={id + "-info"}>
            {hint}
          </p>
        )
      )}
    </div>
  )
}
function Heading({ original = false }: { original?: boolean }) {
  return (
    <div className="tag-heading">
      <div className="feature">
        <span className="tile">
          <s-icon type={original ? "duplicate" : "package"} />
        </span>
        <div>
          <h2>{original ? "Original orders" : "Merged order"}</h2>
          <p className="muted">
            {original ? "Keep these orders for payments, refunds and returns." : "Pack and ship this order once."}
          </p>
        </div>
      </div>
      <div className="row">
        <span className="muted help automatic-label">Automatic tag</span>
        <span className="tag-label">
          <s-icon type="lock" size="small" />
          {original ? originalTag : shippingTag}
        </span>
      </div>
    </div>
  )
}
export function TagFields({ settings: s, patch }: { settings: Settings; patch: (values: Partial<Settings>) => void }) {
  return (
    <>
      <Card>
        <Heading original />
        <TagInput
          label="Add tags to each original order"
          value={s.tags}
          change={(tags) => patch({ tags })}
          hint="Press Enter or comma after each tag."
        />
        <TemplateInput label="Append internal note" value={s.note} change={(note) => patch({ note })} />
      </Card>
      <Card>
        <Heading />
        <TagInput
          label="Add tags to the merged order"
          value={s.mergedTags}
          change={(mergedTags) => patch({ mergedTags })}
        />
        <s-divider />
        <Choice
          label="Copy tags from"
          items={["none", "all", "oldest", "newest"]}
          labels={{
            none: "None",
            all: "All original orders",
            oldest: "Oldest original order",
            newest: "Newest original order"
          }}
          value={s.copyTags}
          change={(copyTags) => patch({ copyTags })}
        />
        {(s.copyTags !== "none" || !!tagProblem(s.hiddenTags)) && (
          <TagInput
            label="Exclude these tags"
            value={s.hiddenTags}
            change={(hiddenTags) => patch({ hiddenTags })}
            hint="Excluded tags stay on the original orders."
          />
        )}
      </Card>
    </>
  )
}
const examples = [
  { name: "#1041", created: 1, tags: ["Amazon", "FBM"] },
  { name: "#1048", created: 2, tags: ["VIP"] }
]
function ExampleOrder({ name, tags, merged = false }: { name: string; tags: string[]; merged?: boolean }) {
  return (
    <div className="tag-example">
      <div className="row">
        <strong>{name}</strong>
        <span className="muted">{merged ? "Merged order" : "Original order"}</span>
      </div>
      <div className="tag-list">
        {tags.map((t) => (
          <span key={t} className="tag-label">
            {t}
          </span>
        ))}
      </div>
    </div>
  )
}
export function TagPreview({ settings: s, now, zone }: { settings: Settings; now: number; zone: string }) {
  const note = expand(
    s.note,
    examples.map((o) => o.name),
    dayAt(now, zone)
  )
  return (
    <>
      <Card>
        <div className="between">
          <h2>Order preview</h2>
          <span className="muted help">Example</span>
        </div>
        {examples.map((o) => (
          <ExampleOrder key={o.name} name={o.name} tags={uniqueTags([...o.tags, ...purchaseTags(s)])} />
        ))}
        <ExampleOrder name="#1052" merged tags={tagsForShipping(s, examples)} />
        <div className="tag-example">
          <strong>Note on both originals</strong>
          <p className="muted">{note || "No extra note"}</p>
        </div>
      </Card>
      <Card>
        <div className="row">
          <s-icon type="lock" />
          <h2>Automatic tags</h2>
        </div>
        <p className="muted">
          Use <strong>merged</strong> to exclude the originals from picking. Use <strong>merged-order</strong> to find
          the parcel to ship.
        </p>
        <s-divider />
        <p className="muted">Undo removes only tags this merge added. Existing tags and staff edits stay in place.</p>
      </Card>
    </>
  )
}
