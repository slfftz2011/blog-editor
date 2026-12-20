import { useEffect, useRef, useState } from 'react'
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
  getCursor: () => number
  selectChar: (dir: 'left' | 'right') => void
  selectCurrentLine: () => void
  selectToLineEdge: (dir: 'left' | 'right', anchor: number) => void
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

type SelectMode = 'idle' | 'char' | 'edge'

const TAP_WINDOW = 350      // 连点判定窗口（ms）
const LONG_PRESS_MS = 450   // 长按判定阈值（ms）

export function KeypadToolbar({ api }: Props) {
  const safeRun = useSafeRun(api)
  const [showSymbols, setShowSymbols] = useState(false)
  const [selectMode, setSelectMode] = useState<SelectMode>('idle')

  // 全部用 ref 保存，避免闭包读到旧值，也不受组件重挂载影响
  const tapCountRef = useRef(0)
  const tapTimerRef = useRef<number | null>(null)
  const pressTimerRef = useRef<number | null>(null)
  const longPressFiredRef = useRef(false)
  const anchorRef = useRef(0)

  // 卸载时清理计时器
  useEffect(() => () => {
    if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current)
    if (pressTimerRef.current !== null) window.clearTimeout(pressTimerRef.current)
  }, [])

  if (!isPocketEdition()) return null

  function clearPressTimer() {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
  }

  // “选择”按钮：按下即启动长按计时
  function onSelectPointerDown(e: React.PointerEvent) {
    e.preventDefault() // 防止编辑器失焦
    longPressFiredRef.current = false
    clearPressTimer()
    pressTimerRef.current = window.setTimeout(() => {
      const tb = api()
      if (!tb) return
      anchorRef.current = tb.getCursor()   // 锁定“原位置”
      setSelectMode('edge')               // 进入行首尾模式
      // 长按是独立手势：清空连点计数，便于随后“点一下”直接退出
      if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current)
      tapTimerRef.current = null
      tapCountRef.current = 0
      longPressFiredRef.current = true
      try { navigator.vibrate?.(15) } catch { /* 忽略不支持震动的环境 */ }
    }, LONG_PRESS_MS)
  }

  function onSelectPointerUp() {
    clearPressTimer()
  }

  // “选择”按钮：连点 1/2/3 次进入/选行/全选；退出只需再点一下（窗口外的独立单击）
  function onSelectClick() {
    if (longPressFiredRef.current) {
      // 长按已消费本次手势，吞掉随后触发的 click
      longPressFiredRef.current = false
      return
    }
    const tb = api()
    if (!tb) return

    // tapCount 为 0 表示这是连点窗口之外的新一轮单击
    const isFreshTap = tapCountRef.current === 0

    // 已在选择模式 + 新一轮单击 → 直接退出（无需凑够第 4 次连点）
    if (selectMode !== 'idle' && isFreshTap) {
      setSelectMode('idle')
      if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current)
      tapTimerRef.current = null
      tapCountRef.current = 0
      tb.focus()
      return
    }

    tapCountRef.current = (tapCountRef.current % 3) + 1
    const n = tapCountRef.current

    if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current)
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0
      tapTimerRef.current = null
    }, TAP_WINDOW)

    if (n === 1) {
      anchorRef.current = tb.getCursor()
      setSelectMode('char')       // 进入逐字符选择模式
      tb.focus()
    } else if (n === 2) {
      tb.selectCurrentLine()      // 连点 2 次：选中当前行
      setSelectMode('char')
    } else if (n === 3) {
      tb.selectAll()              // 连点 3 次：全选
      setSelectMode('char')
    }
  }

  // ← / → 行为随选择模式切换
  function onArrow(dir: 'left' | 'right') {
    const tb = api()
    if (!tb) return
    if (selectMode === 'char') {
      tb.selectChar(dir)                          // 逐字符选左 / 选右
    } else if (selectMode === 'edge') {
      tb.selectToLineEdge(dir, anchorRef.current) // 从锚点直选到行首 / 行尾
    } else {
      dir === 'left' ? tb.moveToLineStart() : tb.moveToLineEnd()
    }
  }

  const selectTitle =
    selectMode === 'edge'
      ? '行首尾选择中：点 ←/→ 从原位置选到行首/行尾；再点一下“选择”退出'
      : selectMode === 'char'
        ? '选择模式：点 ←/→ 逐字符选；连点2次选整行、3次全选；再点一下“选择”退出'
        : '选择：点一次进入选择模式，双击选整行，三击全选，长按后 ←/→ 选到行首/行尾；再点一下退出'

  return (
    <div className="toolbar" style={{ background: 'var(--surface-hover)' }}>
      <div className="toolbar__row">
        {/* 原有的 Tab 保留 */}
        <button className="toolbar__btn" style={{ flex: 1 }} onPointerDown={preventBlur} onClick={() => safeRun(a => a.insertTab())}>Tab</button>

        <div className="toolbar__divider" />

        <button
          className={`toolbar__btn${selectMode !== 'idle' ? ' is-active' : ''}`}
          title={selectTitle}
          onPointerDown={onSelectPointerDown}
          onPointerUp={onSelectPointerUp}
          onPointerCancel={onSelectPointerUp}
          onPointerLeave={onSelectPointerUp}
          onClick={onSelectClick}
        >
          <FontAwesomeIcon icon={faCheckDouble} />
          {selectMode === 'edge' && <span style={{ fontSize: 9, marginLeft: 2 }}>↔</span>}
          {selectMode === 'char' && <span style={{ fontSize: 9, marginLeft: 2 }}>·</span>}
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

        <button
          className="toolbar__btn"
          title={selectMode === 'char' ? '向左选中一个字符' : selectMode === 'edge' ? '从原位置选到行首' : '光标移到行首'}
          onPointerDown={preventBlur}
          onClick={() => onArrow('left')}
        >
          <FontAwesomeIcon icon={faArrowLeft} />
        </button>
        <button
          className="toolbar__btn"
          title={selectMode === 'char' ? '向右选中一个字符' : selectMode === 'edge' ? '从原位置选到行尾' : '光标移到行尾'}
          onPointerDown={preventBlur}
          onClick={() => onArrow('right')}
        >
          <FontAwesomeIcon icon={faArrowRight} />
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