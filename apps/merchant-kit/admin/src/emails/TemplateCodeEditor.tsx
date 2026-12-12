// A code editor for a Liquid template, with HTML and Liquid highlighting, line numbers, search, completion of the
// email's values, and the Worker's Liquid problem marked on its line. It's CodeMirror, which the admin's own
// components don't offer.
import { type Completion, completionKeymap } from "@codemirror/autocomplete"
import { liquid } from "@codemirror/lang-liquid"
import { type Diagnostic, lintGutter, setDiagnostics } from "@codemirror/lint"
import { Annotation, EditorState, Prec } from "@codemirror/state"
import { EditorView, keymap } from "@codemirror/view"
import { basicSetup } from "codemirror"
import type { Ref } from "preact"
import { useEffect, useImperativeHandle, useRef } from "preact/hooks"

/** What the page can do to the editor: put a value at the cursor, or take staff to a line. */
export type EditorHandle = {
  insert(text: string): void
  goTo(line: number, column?: number): void
}

type Props = {
  value: string
  onChange(value: string): void
  /** Ctrl+S or Cmd+S in the editor. */
  onSave(): void
  /** The ID of the element that names the editor, and of the one that describes it. */
  labelledBy: string
  describedBy?: string
  /** The values the template reads, such as `product.title`, offered as completions. */
  values: readonly string[]
  /** The Liquid problem to mark, with the message the gutter shows. */
  problem?: { line?: number; column?: number; message: string } | undefined
  /** Takes the editor's handle, for the page to insert values and go to lines. */
  handleRef: Ref<EditorHandle>
}

/** Completions for Liquid: each value's first part, and under each part the parts that follow it. */
function valueCompletions(values: readonly string[]) {
  const children = new Map<string, Set<string>>()
  for (const value of values) {
    const parts = value.split(".")
    for (let depth = 0; depth < parts.length; depth++) {
      const parent = parts.slice(0, depth).join(".")
      children.set(parent, (children.get(parent) ?? new Set()).add(parts[depth] ?? ""))
    }
  }
  const options = (parent: string): Completion[] =>
    [...(children.get(parent) ?? [])].map((label) => ({
      label,
      type: children.has(parent ? `${parent}.${label}` : label) ? "namespace" : "variable"
    }))
  return { variables: options(""), properties: (path: readonly string[]) => options(path.join(".")) }
}

/** Matches the admin's text fields: its border, radius, focus ring and type sizes. */
const adminTheme = EditorView.theme({
  "&": {
    height: "100%",
    border: "1px solid #8a8a8a",
    borderRadius: "8px",
    backgroundColor: "#fdfdfd",
    fontSize: "12px"
  },
  "&.cm-focused": { outline: "2px solid #005bd3", outlineOffset: "1px" },
  ".cm-scroller": {
    fontFamily: "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace",
    lineHeight: "1.6",
    borderRadius: "8px"
  },
  ".cm-gutters": { backgroundColor: "#f7f7f7", borderRight: "1px solid #ebebeb", borderRadius: "8px 0 0 8px" },
  ".cm-content": { paddingBlock: "8px" }
})

/** Marks a change the page made, such as a reset, which staff didn't type, so it isn't reported back as theirs. */
const fromOutside = Annotation.define<boolean>()

/** Marks a problem from its line to the end of that line. */
function diagnostics(state: EditorState, problem: Props["problem"]): Diagnostic[] {
  if (!problem?.line || problem.line > state.doc.lines) {
    return []
  }
  const line = state.doc.line(problem.line)
  const from = Math.min(line.from + Math.max((problem.column ?? 1) - 1, 0), line.to)
  return [{ from, to: Math.max(line.to, from), severity: "error", message: problem.message }]
}

export function TemplateCodeEditor({
  value,
  onChange,
  onSave,
  labelledBy,
  describedBy,
  values,
  problem,
  handleRef
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  // The latest value and callbacks, which the editor reads when it starts and as staff type.
  const latestRef = useRef({ value, onChange, onSave })
  useEffect(() => {
    latestRef.current = { value, onChange, onSave }
  })
  const valuesKey = values.join(" ")

  useEffect(() => {
    const host = hostRef.current
    if (!host) {
      return
    }
    const editor = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: latestRef.current.value,
        extensions: [
          basicSetup,
          liquid(valueCompletions(valuesKey.split(" "))),
          lintGutter(),
          EditorView.lineWrapping,
          adminTheme,
          EditorView.contentAttributes.of({
            "aria-labelledby": labelledBy,
            ...(describedBy ? { "aria-describedby": describedBy } : {}),
            "aria-multiline": "true"
          }),
          Prec.highest(
            keymap.of([
              ...completionKeymap,
              {
                key: "Mod-s",
                preventDefault: true,
                run: () => {
                  latestRef.current.onSave()
                  return true
                }
              }
            ])
          ),
          EditorView.updateListener.of((update) => {
            const typed = !update.transactions.some((transaction) => transaction.annotation(fromOutside))
            if (update.docChanged && typed) {
              latestRef.current.onChange(update.state.doc.toString())
            }
          })
        ]
      })
    })
    viewRef.current = editor
    return () => {
      editor.destroy()
      viewRef.current = null
    }
  }, [labelledBy, describedBy, valuesKey])

  useImperativeHandle(
    handleRef,
    () => ({
      insert(text) {
        const editor = viewRef.current
        if (!editor) {
          return
        }
        const { from, to } = editor.state.selection.main
        editor.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
          scrollIntoView: true
        })
        editor.focus()
      },
      goTo(line, column = 1) {
        const editor = viewRef.current
        if (!editor) {
          return
        }
        const target = editor.state.doc.line(Math.min(Math.max(line, 1), editor.state.doc.lines))
        editor.dispatch({ selection: { anchor: Math.min(target.from + column - 1, target.to) }, scrollIntoView: true })
        editor.focus()
      }
    }),
    []
  )

  // A value from outside the editor, such as a reset or a discard, replaces what it shows.
  useEffect(() => {
    const editor = viewRef.current
    if (editor && editor.state.doc.toString() !== value) {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: value },
        annotations: fromOutside.of(true)
      })
    }
  }, [value])

  useEffect(() => {
    const editor = viewRef.current
    if (editor) {
      editor.dispatch(setDiagnostics(editor.state, diagnostics(editor.state, problem)))
    }
  }, [problem, value])

  return <div ref={hostRef} style={{ blockSize: "min(70vh, 640px)", minBlockSize: "320px" }} />
}
