import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTriangleExclamation, faXmark, faImage, faLink } from '@fortawesome/free-solid-svg-icons'
import { Spinner } from './Spinner'

export interface PostImageCandidate {
  path: string      // 仓库内完整相对路径
  name: string      // 文件名
  sharedBy: string[] // 除待删文章外，其他引用该图的文章路径
}

interface Props {
  open: boolean
  postName: string
  images: PostImageCandidate[]
  loading?: boolean
  onConfirm: (selectedPaths: string[]) => void
  onCancel: () => void
}

/** P1: 删除文章时逐张勾选要一并清理的关联图片，并标注被其他文章共用的图片 */
export function DeletePostDialog({
  open,
  postName,
  images,
  loading = false,
  onConfirm,
  onCancel,
}: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (open) {
      setSelected(new Set(images.filter(i => i.sharedBy.length === 0).map(i => i.path)))
    }
  }, [open, images])

  if (!open) return null

  const allPaths = images.map(i => i.path)
  const allSelected = images.length > 0 && selected.size === allPaths.length

  function toggle(path: string) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(allPaths))
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !loading) onCancel()
      }}
    >
      <div className="modal-card modal-card--wide" role="alertdialog" aria-modal="true" aria-label="删除文章">
        <div className="modal-card__head">
          <span className="modal-card__icon">
            <FontAwesomeIcon icon={faTriangleExclamation} />
          </span>
          <h3 className="modal-card__title">删除文章</h3>
          <button
            className="btn btn--icon btn--ghost modal-card__close"
            onClick={onCancel}
            disabled={loading}
            aria-label="关闭"
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>

        <p className="modal-card__desc">
          确定要删除《{postName}》吗？此操作无法撤销。
        </p>

        {images.length > 0 ? (
          <>
            <p className="modal-card__desc">
              检测到该文章引用了 {images.length} 张仓库图片，请勾选需要一并清理的文件：
            </p>
            <div className="delete-img-bar">
              <button className="btn btn--ghost btn--sm" onClick={toggleAll} disabled={loading}>
                {allSelected ? '取消全选' : '全选'}
              </button>
              <span className="text-xs text-secondary">已选 {selected.size} / {images.length} 张</span>
            </div>
            <div className="delete-img-list">
              {images.map(img => {
                const shared = img.sharedBy.length > 0
                return (
                  <label key={img.path} className={`delete-img-item${shared ? ' delete-img-item--shared' : ''}`}>
                    <input
                      type="checkbox"
                      checked={selected.has(img.path)}
                      onChange={() => toggle(img.path)}
                      disabled={loading}
                    />
                    <div className="delete-img-item__main">
                      <div className="delete-img-item__title">
                        <FontAwesomeIcon icon={faImage} style={{ marginRight: 6 }} />
                        {img.name}
                      </div>
                      <div className="audit-item__sub" title={img.path}>{img.path}</div>
                      {shared && (
                        <div className="delete-img-item__shared" title={img.sharedBy.join('\n')}>
                          <FontAwesomeIcon icon={faLink} style={{ marginRight: 4 }} />
                          被 {img.sharedBy.length} 篇其他文章引用（{img.sharedBy.slice(0, 2).map(p => p.split('/').pop()).join('、')}
                          {img.sharedBy.length > 2 ? ' 等' : ''}），建议保留
                        </div>
                      )}
                    </div>
                  </label>
                )
              })}
            </div>
          </>
        ) : (
          <p className="modal-card__desc">未检测到该文章引用的本地图片，无需清理资源。</p>
        )}

        <div className="modal-card__actions">
          <button className="btn btn--ghost" onClick={onCancel} disabled={loading}>
            取消
          </button>
          <button className="btn btn--danger" onClick={() => onConfirm(Array.from(selected))} disabled={loading}>
            {loading ? <Spinner size="sm" inline /> : (
              selected.size > 0
                ? `删除文章及 ${selected.size} 张图片`
                : '仅删除文章'
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
