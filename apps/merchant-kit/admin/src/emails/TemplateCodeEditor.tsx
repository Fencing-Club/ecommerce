// A code editor for a Liquid template, with HTML and Liquid highlighting, completion of the email's variables, and the
// Worker's Liquid problem marked on its line. The body gets line numbers, search and Tab to indent; the subject is one
// line. It's CodeMirror, which the admin's own components don't offer. See docs/emails.md.
import { autocompletion, type Completion, completionKeymap } from "@codemirror/autocomplete"
import { indentWithTab } from "@codemirror/commands"
import { liquid } from "@codemirror/lang-liquid"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import {
  Annotation,
  EditorState,
  type Extension,
  Prec,
  RangeSetBuilder,
  StateEffect,
  StateField
} from "@codemirror/state"
import { Decoration, type DecorationSet, EditorView, GutterMarker, keymap, lineNumberMarkers } from "@codemirror/view"
import { tags } from "@lezer/highlight"
import { basicSetup, minimalSetup } from "codemirror"
import type { Ref } from "preact"
import { useEffect, useImperativeHandle, useRef } from "preact/hooks"

/** What the page can do to the editor. */
export type EditorHandle = {
  /** Puts text where the cursor last was, and the cursor just after it. */
  insert(text: string): void
  /** Takes the cursor to a line and column, counted from 1, or to the end. */
  goTo(line?: number, column?: number): void
  focus(): void
}

/** Where a problem is, counted from 1. */
type ProblemPosition = { line?: number | undefined; column?: number | undefined }

type Props = {
  value: string
  onChange(value: string): void
  /** Ctrl+S or Cmd+S in the editor. */
  onSave(): void
  onFocus?(): void
  /** The IDs of the elements that name and describe the editor. */
  labelledBy: string
  describedBy?: string | undefined
  invalid: boolean
  /** The variables the template reads, such as `product.title`, offered as completions. */
  variables: readonly string[]
  /** The Liquid problem to mark on its line, in the body. */
  problem?: ProblemPosition | undefined
  /** One line, as the subject is: Enter adds nothing and pasted line breaks become spaces. */
  singleLine?: boolean
  handleRef: Ref<EditorHandle>
}

/** Completions for Liquid: each variable's first part, and under each part the parts that follow it. */
function variableCompletions(variables: readonly string[]) {
  const children = new Map<string, Set<string>>()
  for (const variable of variables) {
    const parts = variable.split(".")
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

const colors = {
  text: "#1f2328",
  liquid: "#8250df",
  tag: "#116329",
  value: "#0a3069",
  comment: "#6e7781",
  gutter: "#8c8c8c",
  problem: "#b91c1c"
}

/** The Pen's code colors: tags green, attribute values blue, Liquid purple. */
const highlighting = HighlightStyle.define([
  { tag: [tags.tagName, tags.angleBracket], color: colors.tag },
  { tag: [tags.attributeValue, tags.string], color: colors.value },
  { tag: tags.attributeName, color: colors.text },
  { tag: [tags.keyword, tags.controlKeyword, tags.variableName, tags.propertyName, tags.brace], color: colors.liquid },
  { tag: [tags.processingInstruction, tags.special(tags.brace), tags.operator], color: colors.liquid },
  { tag: [tags.number, tags.bool], color: colors.value },
  { tag: tags.comment, color: colors.comment, fontStyle: "italic" }
])

/** Matches the admin's text fields: border, radius, focus ring and type, with the Pen's gutter and current line. */
const theme = EditorView.theme({
  "&": {
    border: "1px solid #8a8a8a",
    borderRadius: "8px",
    backgroundColor: "#ffffff",
    color: colors.text,
    fontSize: "12px"
  },
  "&.cm-focused": { outline: "2px solid #005bd3", outlineOffset: "1px" },
  "&[data-invalid]": { borderColor: colors.problem },
  ".cm-scroller": {
    fontFamily: "'Roboto Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    lineHeight: "19px",
    borderRadius: "8px"
  },
  ".cm-content": { padding: "6px 0" },
  ".cm-line": { padding: "0 12px" },
  ".cm-gutters": {
    backgroundColor: "#f7f7f7",
    color: colors.gutter,
    border: "none",
    borderRadius: "8px 0 0 8px"
  },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 8px 0 10px", minWidth: "26px" },
  ".cm-activeLine": { backgroundColor: "#eef4ff" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: colors.text },
  ".cm-problemLine": { backgroundColor: "#fef2f2" },
  ".cm-problemToken": { textDecoration: `underline 2px ${colors.problem}`, textUnderlineOffset: "3px" },
  ".cm-lineNumbers .cm-gutterElement.cm-problemNumber": {
    color: colors.problem,
    position: "relative",
    paddingLeft: "20px"
  },
  ".cm-problemNumber s-icon": {
    display: "inline-flex",
    position: "absolute",
    insetInlineStart: "4px",
    top: "50%",
    transform: "translateY(-50%)"
  }
})

/** The subject's look: no gutter, and as tall as its text. */
const singleLineTheme = EditorView.theme({
  ".cm-content": { padding: "6px 0" },
  ".cm-line": { padding: "0 12px" }
})

/** Marks a change the page made, such as a discard, which staff didn't type, so it isn't reported back as theirs. */
const fromOutside = Annotation.define<boolean>()

class ProblemNumber extends GutterMarker {
  override elementClass = "cm-problemNumber"

  readonly number: number

  constructor(number: number) {
    super()
    this.number = number
  }

  override eq(other: ProblemNumber) {
    return this.number === other.number
  }

  // A marker with its own DOM replaces CodeMirror's default line number.
  override toDOM(view: EditorView) {
    const doc = view.dom.ownerDocument
    const marker = doc.createElement("span")
    const icon = doc.createElement("s-icon")
    icon.setAttribute("type", "alert-circle")
    icon.setAttribute("tone", "critical")
    icon.setAttribute("size", "small")
    icon.setAttribute("aria-hidden", "true")
    marker.append(icon, String(this.number))
    return marker
  }
}

/**
 * Where a problem's marks go in the document: its whole line, and from its column to the end of the Liquid tag or
 * output it starts, or of the line.
 */
function problemRange(state: EditorState, problem: ProblemPosition | undefined) {
  if (!problem?.line || problem.line > state.doc.lines) {
    return null
  }
  const line = state.doc.line(problem.line)
  const from = Math.min(line.from + Math.max((problem.column ?? 1) - 1, 0), line.to)
  const rest = state.sliceDoc(from, line.to)
  const close = /^(\{\{|\{%)/.test(rest) ? rest.search(/(\}\}|%\})/) : -1
  return { line, from, to: close >= 0 ? from + close + 2 : line.to }
}

/** Tells the editor its problem changed, so it draws the marks again. */
const redrawProblem = StateEffect.define<null>()

/**
 * The body's problem marks: a tinted line, an underline and an icon by its number. They move with edits until the
 * page's next problem, or none, replaces them.
 */
function problemMarks(problem: () => ProblemPosition | undefined) {
  const build = (state: EditorState) => {
    const range = problemRange(state, problem())
    const builder = new RangeSetBuilder<Decoration>()
    if (range) {
      builder.add(range.line.from, range.line.from, Decoration.line({ class: "cm-problemLine" }))
      if (range.to > range.from) {
        builder.add(range.from, range.to, Decoration.mark({ class: "cm-problemToken" }))
      }
    }
    return { decorations: builder.finish(), line: range?.line.from }
  }
  return StateField.define<{ decorations: DecorationSet; line: number | undefined }>({
    create: build,
    update(marks, transaction) {
      if (transaction.effects.some((effect) => effect.is(redrawProblem))) {
        return build(transaction.state)
      }
      if (!transaction.docChanged) {
        return marks
      }
      const line = marks.line === undefined ? undefined : transaction.changes.mapPos(marks.line)
      return {
        decorations: marks.decorations.map(transaction.changes),
        line: line === undefined ? undefined : transaction.state.doc.lineAt(line).from
      }
    },
    provide: (self) => [
      EditorView.decorations.from(self, (marks) => marks.decorations),
      lineNumberMarkers.compute([self], (state) => {
        const { line } = state.field(self)
        const markers = new RangeSetBuilder<GutterMarker>()
        if (line !== undefined) {
          markers.add(line, line, new ProblemNumber(state.doc.lineAt(line).number))
        }
        return markers.finish()
      })
    ]
  })
}

/** Keeps the subject on one line: line breaks typed or pasted become spaces, and Enter adds nothing. */
const oneLine: Extension = [
  EditorState.transactionFilter.of((transaction) => {
    if (!transaction.docChanged || !transaction.newDoc.toString().includes("\n")) {
      return transaction
    }
    const changes: { from: number; to: number; insert: string }[] = []
    transaction.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
      changes.push({ from, to, insert: inserted.toString().replace(/\r?\n/g, " ") })
    })
    return [{ changes, selection: transaction.selection, scrollIntoView: transaction.scrollIntoView }]
  }),
  keymap.of([{ key: "Enter", run: () => true }])
]

export function TemplateCodeEditor({
  value,
  onChange,
  onSave,
  onFocus,
  labelledBy,
  describedBy,
  invalid,
  variables,
  problem,
  singleLine = false,
  handleRef
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  // The latest value, problem and callbacks, which the editor reads when it starts and as staff type.
  const latestRef = useRef({ value, problem, onChange, onSave, onFocus })
  useEffect(() => {
    latestRef.current = { value, problem, onChange, onSave, onFocus }
  })
  const variablesKey = variables.join(" ")

  useEffect(() => {
    const host = hostRef.current
    if (!host) {
      return
    }
    const completions = liquid(variableCompletions(variablesKey.split(" ")))
    const editor = new EditorView({
      parent: host,
      // The editor is in the page's document. Looking its root up from a Polaris component's slot would find the
      // component's shadow root, and CodeMirror's styles would go there, where they can't reach the editor.
      root: host.ownerDocument,
      state: EditorState.create({
        doc: latestRef.current.value,
        extensions: [
          singleLine
            ? [minimalSetup, autocompletion(), oneLine, singleLineTheme]
            : [basicSetup, keymap.of([indentWithTab]), problemMarks(() => latestRef.current.problem)],
          completions,
          syntaxHighlighting(highlighting),
          EditorView.lineWrapping,
          theme,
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
            if (update.focusChanged && update.view.hasFocus) {
              latestRef.current.onFocus?.()
            }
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
  }, [singleLine, variablesKey])

  // The content's accessible name, description and state follow the page without restarting the editor.
  useEffect(() => {
    const content = viewRef.current?.contentDOM
    const frame = viewRef.current?.dom
    if (!content || !frame) {
      return
    }
    content.setAttribute("aria-labelledby", labelledBy)
    content.setAttribute("aria-multiline", String(!singleLine))
    if (describedBy) {
      content.setAttribute("aria-describedby", describedBy)
    } else {
      content.removeAttribute("aria-describedby")
    }
    content.setAttribute("aria-invalid", String(invalid))
    frame.toggleAttribute("data-invalid", invalid)
  }, [labelledBy, describedBy, invalid, singleLine])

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
        const { doc } = editor.state
        const target = line ? doc.line(Math.min(Math.max(line, 1), doc.lines)) : null
        const anchor = target ? Math.min(target.from + column - 1, target.to) : doc.length
        editor.dispatch({ selection: { anchor }, scrollIntoView: true })
        editor.focus()
      },
      focus() {
        viewRef.current?.focus()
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

  // A new problem redraws the marks.
  const problemKey = problem ? `${problem.line ?? ""}:${problem.column ?? ""}` : ""
  useEffect(() => {
    viewRef.current?.dispatch({ effects: redrawProblem.of(null) })
  }, [problemKey])

  return <div ref={hostRef} className={singleLine ? "email-code email-code--line" : "email-code email-code--body"} />
}
