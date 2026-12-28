import { useEffect, useRef, useState } from 'react'
import type { RepoConfig } from '../types'
import { listImages, deleteFile, ImageItem, isConflictError } from '../lib/github'
import { imageRepoPathToUrl, buildImageFallbackChain } from '../lib/imagePaths'
import { useToast } from '../lib/toast'
import { Spinner } from '../components/Spinner'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faFolder, faXmark, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'

interface Props {
  config: RepoConfig
  onBack: () => void
}

export default function ImageListPage({ config, onBack }: Props) {
  const toast = useToast()
  const [images, setImages] = useState<ImageItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [failed, setFailed] = useState<Set<string>>(new Set())
  const fallbackIndex = useRef<Record<string, number>>({})

  function handleThumbError(img: ImageItem, el: HTMLImageElement) {
    const chain = buildImageFallbackChain(img.url, config)
    const idx = (fallbackIndex.current[img.path] ?? 0) + 1
    fallbackIndex.current[img.path] = idx
    if (idx < chain.length) el.src = chain[idx]
    else markFailed(img.path, true)
  }

  function markFailed(path: string, isFailed: boolean) {
    setFailed(prev => {
      if (prev.has(path) === isFailed) return prev
      const next = new Set(prev)
      if (isFailed) next.add(path)
      else next.delete(path)
      return next
    })
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    listImages(config)
      .then(list => !cancelled && setImages(list))
      .catch(e => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [config])

  async function handleCopy(img: ImageItem) {
    const text = `![image](${imageRepoPathToUrl(config, img.path)})`
    try {
      await navigator.clipboard.writeText(text)
      toast.show('已复制 Markdown 链接', 'success')
    } catch {
      window.prompt('复制失败，请手动复制：', text)
    }
  }

  async function handleDelete(img: ImageItem) {
    if (!window.confirm(`确定要删除图片 ${img.name} 吗？\n此操作会影响所有引用该图片的文章！`)) return
    setDeleting(img.path)
    try {
      await deleteFile(config, img.path, `delete image: ${img.path}`)
      setImages(prev => prev.filter(i => i.path !== img.path))
      toast.show('图片已删除', 'success')
    } catch (e: any) {
      if (isConflictError(e)) {
        toast.show('删除失败：远端文件已变更，请返回列表刷新后重试', 'error')
      } else {
        toast.show(`删除失败：${e.message}`, 'error')
      }
    } finally {
      setDeleting(null)
    }
  }

  const grouped = images.reduce((acc, img) => {
    if (!acc[img.folder]) acc[img.folder] = []
    acc[img.folder].push(img)
    return acc
  }, {} as Record<string, ImageItem[]>)

  return (
    <div className="page">
      <div className="content-col">
        <header className="page-header page-header--back">
          <h1 className="page-title" style={{ flex: 1 }}>资源库</h1>
          <button className="btn btn--ghost" onClick={onBack}>返回</button>
          <span className="badge">{images.length} 张</span>
        </header>

        {loading && <Spinner inline label="正在扫描图片…" />}
        {error && <div className="alert alert--error">{error}</div>}
        {!loading && !error && images.length === 0 && <div className="empty">没有找到图片</div>}

        {Object.entries(grouped).map(([folder, imgs]) => (
          <div key={folder} style={{ marginBottom: 'var(--space-6)' }}>
            <h3 style={{ 
              fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', 
              marginBottom: 'var(--space-3)', borderBottom: '1px solid var(--border)', 
              paddingBottom: 4, display: 'flex', alignItems: 'center', gap: 6
            }}>
              <FontAwesomeIcon icon={faFolder} /> {folder === '根目录' ? '根目录' : folder} ({imgs.length})
            </h3>
            
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: 'var(--space-3)' }}>
              {imgs.map(img => (
                <div key={img.path} style={{ position: 'relative', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  <div onClick={() => handleCopy(img)} title="点击复制 Markdown 链接" style={{ height: 100, background: 'var(--surface-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', overflow: 'hidden', position: 'relative' }}>
                    <img
                      src={buildImageFallbackChain(img.url, config)[0]}
                      alt={img.name}
                      loading="lazy"
                      onError={e => handleThumbError(img, e.currentTarget)}
                      onLoad={() => markFailed(img.path, false)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: failed.has(img.path) ? 'none' : 'block' }}
                    />
                    {failed.has(img.path) && (
                      <span className="img-failed" title={img.url}>
                        <FontAwesomeIcon icon={faTriangleExclamation} style={{ marginRight: 4 }} />
                        加载失败
                      </span>
                    )}
                  </div>
                  <div style={{ padding: '4px 6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 10, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }} title={img.name}>
                      {img.name}
                    </span>
                    <button onClick={() => handleDelete(img)} disabled={deleting === img.path} style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 2, fontSize: 12 }} title="删除图片">
                      {deleting === img.path ? '…' : <FontAwesomeIcon icon={faXmark} />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}