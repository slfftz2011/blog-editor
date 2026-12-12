import { useState } from 'react'
import { isPocketEdition } from '../lib/platform'
import { LATEX_SYMBOLS, EXTRA_SYMBOLS } from '../lib/symbols'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { 
  faBold, faItalic, faStrikethrough, faCode, faHeading, 
  faQuoteLeft, faListUl, faListOl, faLink, faCodeBranch, 
  faSquareRootVariable, faTable, faMinus, faShareNodes,
  faCheckDouble, faCopy, faScissors, faPaste, faArrowLeft, faArrowRight 
} from '@fortawesome/free-solid-svg-icons'

export interface ToolbarApi {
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
}

interface Props {
  api: () => ToolbarApi | null
}

interface Action {
  label: React.ReactNode
  title: string
  variant?: 'bold' | 'italic' | 'mono'
  run: (api: ToolbarApi) => void
}

const ACTIONS: Action[] = [
  { label: <FontAwesomeIcon icon={faBold} />, title: '加粗', variant: 'bold', run: a => a.wrap('**', '**', '粗体') },
  { label: <FontAwesomeIcon icon={faItalic} />, title: '斜体', variant: 'italic', run: a => a.wrap('*', '*', '斜体') },
  { label: <FontAwesomeIcon icon={faStrikethrough} />, title: '删除线', run: a => a.wrap('~~', '~~', '删除线') },
  { label: <FontAwesomeIcon icon={faCode} />, title: '行内代码', variant: 'mono', run: a => a.wrap('`', '`', 'code') },
  { label: <FontAwesomeIcon icon={faHeading} />, title: '标题递增', run: a => a.toggleHeading() },
  { label: <FontAwesomeIcon icon={faQuoteLeft} />, title: '引用', run: a => a.insert('\n> ') },
  { label: <FontAwesomeIcon icon={faListUl} />, title: '无序列表', run: a => a.insert('\n- ') },
  { label: <FontAwesomeIcon icon={faListOl} />, title: '有序列表', run: a => a.insert('\n1. ') },
  { label: <FontAwesomeIcon icon={faLink} />, title: '链接', run: a => a.wrap('[', '](url)', '链接文字') },
  { label: <FontAwesomeIcon icon={faCodeBranch} />, title: '代码块', variant: 'mono', run: a => a.insert('\n```\n\n```\n') },
  { label: <FontAwesomeIcon icon={faSquareRootVariable} />, title: '行内公式', run: a => a.wrap('$', '$', 'x^2') },
  { label: <FontAwesomeIcon icon={faTable} />, title: '表格', run: a => a.insert('\n| 列1 | 列2 |\n| --- | --- |\n| 值 | 值 |\n') },
  { label: <FontAwesomeIcon icon={faMinus} />, title: '分割线', run: a => a.insert('\n---\n') },
  { label: <FontAwesomeIcon icon={faShareNodes} />, title: 'Mermaid 图表', run: a => a.insert('\n```mermaid\ngraph TD\n  A[开始] --> B[结束]\n```\n') },
]

const GROUPS = Array.from(new Set(LATEX_SYMBOLS.map(s => s.group)))

function useSafeRun(api: () => ToolbarApi | null) {
  return (fn: (a: ToolbarApi) => void) => {
    const tb = api()
    if (!tb) return
    fn(tb)
    setTimeout(() => tb.focus(), 0)
  }
}

function preventBlur(e: React.SyntheticEvent) {
  e.preventDefault()
}

function btnClass(a: Action) {
  return [
    'toolbar__btn',
    a.variant === 'bold' && 'toolbar__btn--bold',
    a.variant === 'italic' && 'toolbar__btn--italic',
    a.variant === 'mono' && 'toolbar__btn--mono',
  ].filter(Boolean).join(' ')
}

// ================= 1. Markdown 快捷工具栏（上方） =================
export function MarkdownToolbar({ api }: Props) {
  const [showLatex, setShowLatex] = useState(false)
  const safeRun = useSafeRun(api)

  return (
    <div className="toolbar">
      <div className="toolbar__row">
        {ACTIONS.map(a => (
          <button
            key={a.title}
            type="button"
            className={btnClass(a)}
            title={a.title}
            aria-label={a.title}
            onMouseDown={preventBlur}
            onTouchStart={preventBlur}
            onClick={() => safeRun(a.run)}
          >
            {a.label}
          </button>
        ))}
        <div className="toolbar__divider" />
        <button
          type="button"
          className={`toolbar__btn toolbar__btn--mono${showLatex ? ' is-active' : ''}`}
          title="LaTeX 符号"
          onMouseDown={preventBlur}
          onTouchStart={preventBlur}
          onClick={() => setShowLatex(v => !v)}
        >
          ∑…
        </button>
      </div>

      {showLatex && (
        <div className="latex-drawer">
          {GROUPS.map(group => (
            <div key={group} className="latex-group">
              <div className="latex-group__label">{group}</div>
              <div className="latex-grid">
                {LATEX_SYMBOLS.filter(s => s.group === group).map(s => (
                  <button
                    key={s.command}
                    type="button"
                    className="latex-symbol"
                    onMouseDown={preventBlur}
                    onTouchStart={preventBlur}
                    onClick={() => {
                      safeRun(a => a.insert(s.command + ' '))
                      setShowLatex(false)
                    }}
                  >
                    {s.display}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function KeypadToolbar({ api }: Props) {
  const safeRun = useSafeRun(api)
  const [showSymbols, setShowSymbols] = useState(false)

  if (!isPocketEdition()) return null

  return (
    <div className="toolbar" style={{ background: 'var(--surface-hover)' }}>
      <div className="toolbar__row">
        {/* 原有的 Tab 保留 */}
        <button className="toolbar__btn" style={{ flex: 1 }} onPointerDown={preventBlur} onClick={() => safeRun(a => a.insertTab())}>Tab</button>
        
        <div className="toolbar__divider" />

        <button className="toolbar__btn" title="全选" onPointerDown={preventBlur} onClick={() => safeRun(a => a.selectAll())}>
          <FontAwesomeIcon icon={faCheckDouble} /> {/* 全选图标换成双勾 */}
        </button>
        <button className="toolbar__btn" title="复制" onPointerDown={preventBlur} onClick={() => safeRun(a => a.copy())}>
          <FontAwesomeIcon icon={faCopy} />
        </button>
        <button className="toolbar__btn" title="剪切" onPointerDown={preventBlur} onClick={() => safeRun(a => a.cut())}>
          <FontAwesomeIcon icon={faScissors} />
        </button>
        <button className="toolbar__btn" title="粘贴" onPointerDown={preventBlur} onClick={() => safeRun(a => a.paste())}>
          <FontAwesomeIcon icon={faPaste} />
        </button>
        
        <div className="toolbar__divider" />
        
        <button className="toolbar__btn" title="光标移到行首" onPointerDown={preventBlur} onClick={() => safeRun(a => a.moveToLineStart())}>
          <FontAwesomeIcon icon={faArrowLeft} /> {/* 换成基础左箭头 */}
        </button>
        <button className="toolbar__btn" title="光标移到行尾" onPointerDown={preventBlur} onClick={() => safeRun(a => a.moveToLineEnd())}>
          <FontAwesomeIcon icon={faArrowRight} /> {/* 换成基础右箭头 */}
        </button>

        <div className="toolbar__divider" />
        
        <button 
          className={`toolbar__btn ${showSymbols ? 'is-active' : ''}`} 
          onPointerDown={preventBlur} 
          onClick={() => setShowSymbols(v => !v)}
          title="特殊字符"
        >
          #+
        </button>
      </div>
      
      {/* 特殊字符面板 */}
      {showSymbols && (
        <div className="latex-drawer" style={{ padding: '8px' }}>
          <div className="latex-grid">
            {EXTRA_SYMBOLS.map(s => (
              <button 
                key={s} 
                type="button"
                className="latex-symbol" 
                onMouseDown={preventBlur}
                onTouchStart={preventBlur}
                onClick={() => safeRun(a => a.insert(s))}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}