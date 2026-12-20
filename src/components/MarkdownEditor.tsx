import { useEffect, useRef } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'
import { 
  cursorCharLeft, cursorCharRight, cursorLineUp, cursorLineDown,
  selectCharLeft, selectCharRight, selectLineUp, selectLineDown,
  indentMore 
} from '@codemirror/commands'

interface Props {
  value: string
  onChange: (v: string) => void
  onReady?: (api: EditorApi) => void
}

export interface EditorApi {
  insert: (text: string) => void
  wrap: (prefix: string, suffix: string, placeholder: string) => void
  toggleHeading: () => void
  moveCursor: (dir: 'left' | 'right' | 'up' | 'down', select: boolean) => void
  insertTab: () => void
  focus: () => void
  selectAll: () => void
  copy: () => void
  cut: () => void
  paste: () => Promise<void>
  moveToLineStart: () => void
  moveToLineEnd: () => void
  /** 当前光标（选区 head）在文档中的位置，用作选择锚点 */
  getCursor: () => number
  /** 选择模式下：保持锚点，向目标方向逐字符扩展选区 */
  selectChar: (dir: 'left' | 'right') => void
  /** 选中当前光标所在的行（行首到行尾） */
  selectCurrentLine: () => void
  /** 行首尾模式下：从锚点一次性选到该行行首 / 行尾 */
  selectToLineEdge: (dir: 'left' | 'right', anchor: number) => void
}

/**
 * 用稳定类名映射 markdown 语法，颜色全部交给 CSS 变量，
 * 这样切换深浅色时编辑器不需要重建。
 */
const mdHighlight = HighlightStyle.define([
  { tag: t.heading, class: 'cm-md-heading' },
  { tag: t.strong, class: 'cm-md-strong' },
  { tag: t.emphasis, class: 'cm-md-em' },
  { tag: t.strikethrough, class: 'cm-md-strike' },
  { tag: t.link, class: 'cm-md-link' },
  { tag: t.url, class: 'cm-md-url' },
  { tag: t.monospace, class: 'cm-md-mono' },
  { tag: t.quote, class: 'cm-md-quote' },
  { tag: t.processingInstruction, class: 'cm-md-punct' },
  { tag: t.contentSeparator, class: 'cm-md-hr' },
  { tag: t.meta, class: 'cm-md-meta' },
  { tag: t.keyword, class: 'cm-md-keyword' },
  { tag: t.string, class: 'cm-md-string' },
  { tag: t.number, class: 'cm-md-number' },
  { tag: t.comment, class: 'cm-md-comment' },
])

export default function MarkdownEditor({ value, onChange, onReady }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    if (!ref.current) return
    const view = new EditorView({
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          markdown(),
          EditorView.lineWrapping,
          syntaxHighlighting(mdHighlight),
          // 只放必须动态生效的，其余全交给 editor.css
          EditorView.theme({
            '&': { height: '100%' },
            '&.cm-focused': { outline: 'none' },
          }),
          EditorView.updateListener.of(update => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString())
            }
          }),
        ],
      }),
      parent: ref.current,
    })
    viewRef.current = view

    onReady?.({
      insert: text => {
        view.dispatch(view.state.replaceSelection(text))
        view.focus()
      },
      wrap: (prefix, suffix, placeholder) => {
        const { from, to } = view.state.selection.main
        const selected = view.state.sliceDoc(from, to)
        const text = selected || placeholder
        const insert = prefix + text + suffix
        view.dispatch({
          changes: { from, to, insert },
          selection: {
            anchor: from + prefix.length,
            head: from + prefix.length + text.length,
          },
        })
        view.focus()
      },
      toggleHeading: () => {
        const line = view.state.doc.lineAt(view.state.selection.main.head)
        const text = line.text
        const match = text.match(/^(#{1,5})\s/)
        let newPrefix = '# '
        if (match) {
          newPrefix = '#'.repeat(match[1].length + 1) + ' '
        }
        const newText = match 
          ? newPrefix + text.slice(match[0].length) 
          : newPrefix + text
        
        view.dispatch({
          changes: { from: line.from, to: line.to, insert: newText },
          selection: { anchor: line.from + newPrefix.length }
        })
        view.focus()
      },
      moveCursor: (dir, select) => {
        let cmd
        if (select) {
          cmd = dir === 'left' ? selectCharLeft 
              : dir === 'right' ? selectCharRight
              : dir === 'up' ? selectLineUp 
              : selectLineDown
        } else {
          cmd = dir === 'left' ? cursorCharLeft 
              : dir === 'right' ? cursorCharRight
              : dir === 'up' ? cursorLineUp 
              : cursorLineDown
        }
        cmd(view)
        view.focus()
      },
      insertTab: () => {
        indentMore(view)
        view.focus()
      },
      focus: () => view.focus(),
      selectAll: () => {
        view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } })
        view.focus()
      },
      copy: () => {
        const { from, to } = view.state.selection.main
        if (from !== to) {
          const text = view.state.sliceDoc(from, to)
          navigator.clipboard.writeText(text).catch(() => {})
        }
        view.focus()
      },
      cut: () => {
        const { from, to } = view.state.selection.main
        if (from !== to) {
          const text = view.state.sliceDoc(from, to)
          navigator.clipboard.writeText(text).catch(() => {})
          view.dispatch({ changes: { from, to, insert: '' } })
        }
        view.focus()
      },
      paste: async () => {
        try {
          const text = await navigator.clipboard.readText()
          if (text) {
            view.dispatch(view.state.replaceSelection(text))
          }
        } catch (e) {
          console.warn('读取剪贴板失败，系统可能限制了权限', e)
        }
        view.focus()
      },
      moveToLineStart: () => {
        const pos = view.state.selection.main.head
        const line = view.state.doc.lineAt(pos)
        view.dispatch({ selection: { anchor: line.from } })
        view.focus()
      },
      moveToLineEnd: () => {
        const pos = view.state.selection.main.head
        const line = view.state.doc.lineAt(pos)
        view.dispatch({ selection: { anchor: line.to } })
        view.focus()
      },
      getCursor: () => view.state.selection.main.head,
      selectChar: dir => {
        const cmd = dir === 'left' ? selectCharLeft : selectCharRight
        cmd(view)
        view.focus()
      },
      selectCurrentLine: () => {
        const line = view.state.doc.lineAt(view.state.selection.main.head)
        view.dispatch({ selection: { anchor: line.from, head: line.to } })
        view.focus()
      },
      selectToLineEdge: (dir, anchor) => {
        const line = view.state.doc.lineAt(anchor)
        view.dispatch({
          selection: { anchor, head: dir === 'left' ? line.from : line.to },
        })
        view.focus()
      },
    })

    return () => {
      view.destroy()
      viewRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    if (view.state.doc.toString() !== value) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
      })
    }
  }, [value])

  return <div ref={ref} style={{ height: '100%', overflow: 'hidden' }} />
}