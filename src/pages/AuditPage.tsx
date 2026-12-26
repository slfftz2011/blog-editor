import { useCallback, useEffect, useState } from 'react'
import type { RepoConfig } from '../types'
import { runResourceAudit, AuditResult, BrokenRef } from '../lib/audit'
import { deleteFile, isConflictError } from '../lib/github'
import { useToast } from '../lib/toast'
import { Spinner } from '../components/Spinner'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faArrowLeft, faRotate, faTriangleExclamation, faCircleCheck,
  faImage, faTrashCan, faArrowUpRightFromSquare,
} from '@fortawesome/free-solid-svg-icons'

interface Props {
  config: RepoConfig
  onBack: () => void
  onOpenPost: (path: string) => void
}

export default function AuditPage({ config, onBack, onOpenPost }: Props) {
  const toast = useToast()
  const [result, setResult] = useState<AuditResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [cleaning, setCleaning] = useState(false)

  const run = useCallback(async () => {
    setLoading(true)
    setError(null)
    setResult(null)
    setSelected(new Set())
    setProgress(null)
    try {
      const res = await runResourceAudit(config, (done, total) => setProgress({ done, total }))
      setResult(res)
    } catch (e: any) {
      setError(e.message)
      toast.show(`体检失败：${e.message}`, 'error')
    } finally {
      setLoading(false)
      setProgress(null)
    }
  }, [config, toast])

  useEffect(() => { void run() }, [run])

  function toggleSelect(path: string) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  function toggleAll() {
    if (!result) return
    const all = result.orphanImages.map(i => i.path)
    setSelected(prev => prev.size === all.length ? new Set() : new Set(all))
  }

  async function handleCleanSelected() {
    if (!result || selected.size === 0) return
    const paths = Array.from(selected)
    if (!window.confirm(`确定要删除选中的 ${paths.length} 张未引用图片吗？此操作无法撤销。`)) return
    setCleaning(true)
    let ok = 0
    let fail = 0
    try {
      for (const p of paths) {
        try {
          await deleteFile(config, p, `cleanup orphan image: ${p}`)
          ok++
        } catch (e: any) {
          fail++
          if (isConflictError(e)) {
            toast.show(`清理中止：远端已变更，请重新体检`, 'error')
            break
          }
        }
      }
      setResult(prev => prev ? {
        ...prev,
        imageCount: prev.imageCount - ok,
        orphanImages: prev.orphanImages.filter(i => !selected.has(i.path)),
      } : prev)
      setSelected(new Set())
      toast.show(`已清理 ${ok} 张${fail ? `，${fail} 张失败` : ''}`, fail ? 'error' : 'success')
    } finally {
      setCleaning(false)
    }
  }

  const health = result
    ? result.broken.length === 0 && result.orphanImages.length === 0
    : false

  return (
    <div className="page">
      <div className="content-col">
        <header className="page-header page-header--back">
          <button className="btn btn--icon btn--ghost" onClick={onBack} title="返回">
            <FontAwesomeIcon icon={faArrowLeft} />
          </button>
          <h1 className="page-title" style={{ flex: 1 }}>资源体检</h1>
          <button className="btn btn--outline" onClick={() => void run()} disabled={loading} title="重新体检">
            {loading ? <Spinner size="sm" /> : <FontAwesomeIcon icon={faRotate} />}
          </button>
        </header>

        <p className="text-secondary text-sm" style={{ marginBottom: 'var(--space-4)', lineHeight: 1.6 }}>
          扫描全部文章的本地图片引用，找出失效链接与未被任何文章引用的图片，帮助你保持博客资源整洁。
        </p>

        {loading && (
          <div className="card" style={{ display: 'flex', justifyContent: 'center' }}>
            <Spinner
              size="lg"
              label={progress && progress.total > 0
                ? `已扫描 ${progress.done} / ${progress.total} 篇文章…`
                : '正在读取仓库文件树…'}
            />
          </div>
        )}

        {error && <div className="alert alert--error">{error}</div>}

        {result && !loading && (
          <>
            {health ? (
              <div className="alert alert--success" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FontAwesomeIcon icon={faCircleCheck} />
                <span>资源状态良好，未发现失效引用或未使用图片。</span>
              </div>
            ) : (
              <div className="alert alert--warning" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FontAwesomeIcon icon={faTriangleExclamation} />
                <span>
                  发现 {result.broken.length} 处失效引用、{result.orphanImages.length} 张未引用图片。
                </span>
              </div>
            )}

            <div className="audit-stats">
              <div className="audit-stat">
                <div className="audit-stat__num">{result.postCount}</div>
                <div className="audit-stat__label">文章</div>
              </div>
              <div className="audit-stat">
                <div className="audit-stat__num">{result.imageCount}</div>
                <div className="audit-stat__label">图片</div>
              </div>
              <div className="audit-stat">
                <div className="audit-stat__num">{result.refCount}</div>
                <div className="audit-stat__label">本地引用</div>
              </div>
              <div className="audit-stat">
                <div className="audit-stat__num" style={{ color: result.broken.length ? 'var(--danger)' : undefined }}>
                  {result.broken.length}
                </div>
                <div className="audit-stat__label">失效引用</div>
              </div>
            </div>

            {/* 失效引用 */}
            {result.broken.length > 0 && (
              <section style={{ marginTop: 'var(--space-6)' }}>
                <h3 className="audit-section__title" style={{ color: 'var(--danger)' }}>
                  <FontAwesomeIcon icon={faTriangleExclamation} /> 失效图片引用 ({result.broken.length})
                </h3>
                <p className="text-xs text-secondary" style={{ marginBottom: 'var(--space-3)' }}>
                  文章引用了这些链接，但仓库中找不到对应文件。点击可打开文章定位修复。
                </p>
                <div className="audit-list">
                  {result.broken.map((b: BrokenRef, i) => (
                    <div key={`${b.postPath}:${b.line}:${i}`} className="audit-item">
                      <div className="audit-item__main">
                        <div className="audit-item__title">
                          {b.postName}
                          <span className="badge">第 {b.line} 行</span>
                        </div>
                        <div className="audit-item__meta" title={b.rawUrl}>{b.rawUrl}</div>
                        <div className="audit-item__sub" title={b.guessPath}>推测路径：{b.guessPath}</div>
                      </div>
                      <button className="btn btn--ghost btn--icon" onClick={() => onOpenPost(b.postPath)} title="打开文章修复">
                        <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 孤儿图片 */}
            <section style={{ marginTop: 'var(--space-6)' }}>
              <h3 className="audit-section__title">
                <FontAwesomeIcon icon={faImage} /> 未引用图片 ({result.orphanImages.length})
              </h3>
              {result.orphanImages.length === 0 ? (
                <p className="text-sm text-secondary">仓库中的图片均被文章引用。</p>
              ) : (
                <>
                  <div className="audit-clean-bar">
                    <button className="btn btn--ghost btn--sm" onClick={toggleAll} disabled={cleaning}>
                      {selected.size === result.orphanImages.length ? '取消全选' : '全选'}
                    </button>
                    <span className="text-xs text-secondary">已选 {selected.size} 张</span>
                    <button
                      className="btn btn--danger btn--sm"
                      onClick={() => void handleCleanSelected()}
                      disabled={selected.size === 0 || cleaning}
                      style={{ marginLeft: 'auto' }}
                    >
                      {cleaning ? <Spinner size="sm" inline /> : (
                        <><FontAwesomeIcon icon={faTrashCan} style={{ marginRight: 6 }} />删除选中</>
                      )}
                    </button>
                  </div>
                  <div className="audit-list">
                    {result.orphanImages.map(img => (
                      <label key={img.path} className="audit-item audit-item--check">
                        <input
                          type="checkbox"
                          checked={selected.has(img.path)}
                          onChange={() => toggleSelect(img.path)}
                          disabled={cleaning}
                        />
                        <div className="audit-item__main">
                          <div className="audit-item__title">{img.name}</div>
                          <div className="audit-item__sub" title={img.path}>{img.path}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
