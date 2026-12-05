import { useState, useEffect } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faXmark } from '@fortawesome/free-solid-svg-icons'

interface Props {
  isOpen: boolean
  content: string
  onClose: () => void
  onSave: (newContent: string) => void
}

function extractFrontmatter(content: string) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!match) return { meta: {}, body: content }

  const yamlStr = match[1]
  const body = content.slice(match[0].length)
  const meta: Record<string, any> = {}

  const lines = yamlStr.split(/\r?\n/)
  let currentKey: string | null = null

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line.trim()) continue

    if (line.trim().startsWith('- ')) {
      if (currentKey) {
        if (!Array.isArray(meta[currentKey])) meta[currentKey] = []
        meta[currentKey].push(line.trim().slice(2).trim())
      }
      continue
    }

    const idx = line.indexOf(':')
    if (idx > -1 && (line[0] !== ' ' && line[0] !== '\t')) {
      const key = line.slice(0, idx).trim()
      const rawVal = line.slice(idx + 1).trim()
      currentKey = key

      let parsedVal: string | string[] = rawVal
      if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
        parsedVal = rawVal.slice(1, -1).split(',').map((s: string) => s.trim()).filter(Boolean)
      } else if (rawVal !== '') {
        if ((rawVal.startsWith('"') && rawVal.endsWith('"')) || (rawVal.startsWith("'") && rawVal.endsWith("'"))) {
          parsedVal = rawVal.slice(1, -1)
        }
      }
      meta[key] = parsedVal
    }
  }
  return { meta, body }
}

function buildContent(meta: Record<string, any>, body: string) {
  let yaml = '---\n'
  Object.entries(meta).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return
    if (Array.isArray(v)) {
      if (v.length === 0) return
      yaml += `${k}:\n`
      v.forEach(item => yaml += `  - ${item}\n`)
    } else {
      yaml += `${k}: ${v}\n`
    }
  })
  yaml += '---\n'
  return yaml + body.trimStart()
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

  useEffect(() => {
    if (!isOpen) return
    const res = extractFrontmatter(content)
    setMeta(res.meta)
    setBody(res.body)
  }, [isOpen, content])

  if (!isOpen) return null

  function handleSave() {
    onSave(buildContent(meta, body))
    onClose()
  }

  const handleChange = (key: string, val: any) => {
    setMeta(prev => ({ ...prev, [key]: val }))
  }

  // 处理 Tags 和 Categories 的添加/删除
  const handleAddTag = (key: string, val: string) => {
    if (!val.trim()) return
    const arr = Array.isArray(meta[key]) ? meta[key] : (meta[key] ? [meta[key]] : [])
    if (!arr.includes(val.trim())) {
      handleChange(key, [...arr, val.trim()])
    }
  }
  const handleRemoveTag = (key: string, index: number) => {
    const arr = Array.isArray(meta[key]) ? meta[key] : []
    handleChange(key, arr.filter((_: any, i: number) => i !== index))
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16
    }}>
      <div style={{
        background: 'var(--surface)', borderRadius: 'var(--radius-lg)', width: '100%', maxWidth: 480, maxHeight: '90vh',
        display: 'flex', flexDirection: 'column', boxShadow: 'var(--shadow-lg)'
      }}>
        <div style={{ padding: 'var(--space-5)', borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>文章属性</h2>
          <p className="text-xs text-secondary" style={{ marginTop: 4 }}>可视化配置 Front-matter</p>
        </div>
        
        <div style={{ flex: 1, overflowY: 'auto', padding: 'var(--space-5)' }}>
          {PRESET_FIELDS.map(field => (
            <div className="field" key={field.key}>
              <label className="field__label">{field.label}</label>
              <input 
                className="input" 
                value={meta[field.key] || ''} 
                onChange={e => handleChange(field.key, e.target.value)} 
                placeholder={field.placeholder} 
              />
            </div>
          ))}

          {/* 渲染 Tags 和 Categories 作为可视化标签 */}
          {['tags', 'categories'].map(key => {
            const arr = Array.isArray(meta[key]) ? meta[key] : (meta[key] ? [meta[key]] : [])
            return (
              <div className="field" key={key}>
                <label className="field__label">{key === 'tags' ? '标签 (tags)' : '分类 (categories)'}</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {arr.map((t: string, i: number) => (
                    <span key={i} style={{
                      background: 'var(--surface-hover)', padding: '4px 8px', borderRadius: 'var(--radius-sm)',
                      fontSize: 13, display: 'flex', alignItems: 'center', gap: 6
                    }}>
                      {t}
                      <button style={{ background: 'none', border: 'none', color: 'var(--text-tertiary)', cursor: 'pointer', padding: 0 }} onClick={() => handleRemoveTag(key, i)}>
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

          <div style={{ marginTop: 'var(--space-6)', borderTop: '1px dashed var(--border)', paddingTop: 'var(--space-4)' }}>
            <h3 className="text-sm" style={{ marginBottom: 'var(--space-3)' }}>其他自定义字段</h3>
            {Object.entries(meta).map(([k, v]) => {
              if (PRESET_FIELDS.some(f => f.key === k) || k === 'tags' || k === 'categories') return null
              return (
                <div className="field" key={k}>
                  <label className="field__label">{k}</label>
                  <input className="input" value={Array.isArray(v) ? v.join(', ') : v} onChange={e => handleChange(k, e.target.value)} />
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

        <div style={{ padding: 'var(--space-4)', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="btn btn--ghost" onClick={onClose}>取消</button>
          <button className="btn btn--primary" onClick={handleSave}>应用修改</button>
        </div>
      </div>
    </div>
  )
}