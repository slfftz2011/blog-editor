import { useState, useEffect } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faXmark } from '@fortawesome/free-solid-svg-icons'
import { parseFrontmatter, stringifyFrontmatter, fieldValue, arrayValue } from '../lib/frontmatter'

interface Props {
  isOpen: boolean
  content: string
  onClose: () => void
  onSave: (newContent: string) => void
}

const PRESET_FIELDS = [
  { key: 'title', label: '标题', placeholder: '文章标题' },
  { key: 'date', label: '日期', placeholder: 'YYYY-MM-DD HH:mm:ss' },
  { key: 'description', label: '摘要', placeholder: '用于 SEO 和首页展示' },
  { key: 'cover', label: '封面图', placeholder: '/img/cover.jpg' },
  { key: 'top_img', label: '顶部图', placeholder: '/img/top.jpg' },
]

export default function FrontmatterModal({ isOpen, content, onClose, onSave }: Props) {
  const [meta, setMeta] = useState<Record<string, any>>({})
  const [body, setBody] = useState('')
  const [parseError, setParseError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const res = parseFrontmatter(content)
    setMeta(res.meta)
    setBody(res.body)
    setParseError(res.error || null)
  }, [isOpen, content])

  if (!isOpen) return null

  function handleSave() {
    onSave(stringifyFrontmatter(meta, body))
    onClose()
  }

  const handleChange = (key: string, val: any) => {
    setMeta(prev => ({ ...prev, [key]: val }))
  }

  // 处理 Tags 和 Categories 的添加/删除
  const handleAddTag = (key: string, val: string) => {
    if (!val.trim()) return
    const arr = arrayValue(meta[key])
    if (!arr.includes(val.trim())) {
      handleChange(key, [...arr, val.trim()])
    }
  }
  const handleRemoveTag = (key: string, index: number) => {
    const arr = arrayValue(meta[key])
    handleChange(key, arr.filter((_: string, i: number) => i !== index))
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-card modal-card--sheet" role="dialog" aria-modal="true" aria-label="文章属性">
        <div className="modal-card__headbar">
          <h2 className="modal-card__title">文章属性</h2>
          <p className="text-xs text-secondary">可视化配置 Front-matter</p>
        </div>

        <div className="modal-card__body">
          {parseError && <div className="alert alert--error">{parseError}</div>}
          {PRESET_FIELDS.map(field => (
            <div className="field" key={field.key}>
              <label className="field__label">{field.label}</label>
              <input 
                className="input" 
                value={fieldValue(meta[field.key])} 
                onChange={e => handleChange(field.key, e.target.value)} 
                placeholder={field.placeholder} 
              />
            </div>
          ))}

          {/* 渲染 Tags 和 Categories 作为可视化标签 */}
          {['tags', 'categories'].map(key => {
            const arr = arrayValue(meta[key])
            return (
              <div className="field" key={key}>
                <label className="field__label">{key === 'tags' ? '标签 (tags)' : '分类 (categories)'}</label>
                <div className="meta-chips">
                  {arr.map((t: string, i: number) => (
                    <span key={i} className="meta-chip">
                      {t}
                      <button type="button" className="meta-chip__remove" onClick={() => handleRemoveTag(key, i)} aria-label={`移除 ${t}`}>
                        <FontAwesomeIcon icon={faXmark} />
                      </button>
                    </span>
                  ))}
                </div>
                <input 
                  className="input" 
                  placeholder="输入后按回车添加..." 
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddTag(key, e.currentTarget.value)
                      e.currentTarget.value = ''
                    }
                  }} 
                />
              </div>
            )
          })}

          <div className="meta-custom">
            <h3 className="meta-custom__title">其他自定义字段</h3>
            {Object.entries(meta).map(([k, v]) => {
              if (PRESET_FIELDS.some(f => f.key === k) || k === 'tags' || k === 'categories') return null
              return (
                <div className="field" key={k}>
                  <label className="field__label">{k}</label>
                  <input className="input" value={fieldValue(v)} onChange={e => handleChange(k, e.target.value)} />
                </div>
              )
            })}
            <button 
              className="btn btn--ghost btn--sm" 
              onClick={() => {
                const key = window.prompt('输入自定义字段名 (如 mathjax)')
                if (key && !meta[key]) handleChange(key, '')
              }}
            >
              + 添加字段
            </button>
          </div>
        </div>

        <div className="modal-card__footbar">
          <button className="btn btn--ghost" onClick={onClose}>取消</button>
          <button className="btn btn--primary" onClick={handleSave}>应用修改</button>
        </div>
      </div>
    </div>
  )
}