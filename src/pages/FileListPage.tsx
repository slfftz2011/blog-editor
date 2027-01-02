import { useEffect, useState } from 'react'
import type { RepoConfig, FileItem } from '../types'
import { listMdFiles, listAllBlobPaths, deleteFile, renameFile, readFile, isConflictError } from '../lib/github'
import { resolvePostImagePaths, findSharedPostImages } from '../lib/audit'
import { listDrafts } from '../lib/draft'
import { repoId } from '../lib/storage'
import { useToast } from '../lib/toast'
import { Spinner } from '../components/Spinner'
import { DeletePostDialog, PostImageCandidate } from '../components/DeletePostDialog'
import ActionRunsPanel from '../components/ActionRunsPanel'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { 
  faImage, faPen, faXmark, faGear, 
  faCircleInfo, faCircleQuestion, faPlus, faTrashCan, faHeartPulse
} from '@fortawesome/free-solid-svg-icons'

interface Props {
  config: RepoConfig
  onOpenSettings: () => void
  onOpenDrafts: () => void
  onOpenImages: () => void
  onOpenAudit: () => void
  onOpenHelp: () => void
  onOpenAbout: () => void
  onOpenFile: (path: string, isNew?: boolean) => void
  repoCount?: number
}

export default function FileListPage({
  config, onOpenSettings, onOpenDrafts, onOpenImages, onOpenAudit, onOpenHelp, onOpenAbout, onOpenFile, repoCount = 1,
}: Props) {
  const toast = useToast()
  const [files, setFiles] = useState<FileItem[]>([])
  const [draftCount, setDraftCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ file: FileItem; images: PostImageCandidate[] } | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [search, setSearch] = useState('')

  useEffect(() => {
    setDraftCount(listDrafts(repoId(config)).length)
  }, [config])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    listMdFiles(config)
      .then(list => !cancelled && setFiles(list))
      .catch(e => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [config])

  const filteredFiles = files.filter(f => 
    f.name.toLowerCase().includes(search.toLowerCase())
  )

  function handleNew() {
    const name = window.prompt('文件名（支持包含 . 号）')
    if (!name?.trim()) return
    const safe = name.trim().replace(/[\\/:*?"<>|]/g, '-')
    const fileName = safe.endsWith('.md') ? safe : `${safe}.md`
    onOpenFile(`${config.postsPath.replace(/\/+$/, '')}/${fileName}`, true)
  }

  async function handleRename(f: FileItem) {
    const baseName = f.name.endsWith('.md') ? f.name.slice(0, -3) : f.name
    const newName = window.prompt('输入新的文件名', baseName)
    if (!newName || newName.trim() === baseName) return
    
    const safe = newName.trim().replace(/[\\/:*?"<>|]/g, '-')
    const newFileName = safe.endsWith('.md') ? safe : `${safe}.md`
    if (newFileName === f.name) return
    
    setActionLoading(f.path)
    try {
      const oldPath = f.path
      const newPath = oldPath.replace(/[^/]+$/, newFileName)
      await renameFile(config, oldPath, newPath, `rename: ${f.name} -> ${newFileName}`)
      
      setFiles(prev => prev.map(item => 
        item.path === oldPath ? { path: newPath, name: newFileName } : item
      ))
      toast.show('文章已重命名', 'success')
    } catch (e: any) {
      if (isConflictError(e)) {
        toast.show('重命名失败：远端文件已变更，请刷新列表后重试', 'error')
      } else {
        toast.show(`重命名失败：${e.message}`, 'error')
      }
    } finally {
      setActionLoading(null)
    }
  }

  // P1: 分析文章的关联图片与共用情况，再打开多选确认弹窗
  async function handleDelete(f: FileItem) {
    setActionLoading(f.path)
    try {
      const [{ content }, allPaths] = await Promise.all([
        readFile(config, f.path),
        listAllBlobPaths(config),
      ])
      const imagePaths = resolvePostImagePaths(content, config, f.path, new Set(allPaths))
      const shared = imagePaths.length > 0
        ? await findSharedPostImages(config, f.path, imagePaths)
        : new Map<string, string[]>()
      const images: PostImageCandidate[] = imagePaths.map(p => ({
        path: p,
        name: p.split('/').pop() || p,
        sharedBy: shared.get(p) || [],
      }))
      setDeleteTarget({ file: f, images })
    } catch (e: any) {
      if (isConflictError(e)) {
        toast.show('读取文章失败：远端文件已变更，请刷新列表后重试', 'error')
      } else {
        toast.show(`无法分析关联图片：${e.message}`, 'error')
      }
    } finally {
      setActionLoading(null)
    }
  }

  async function confirmDelete(selectedPaths: string[]) {
    const target = deleteTarget
    if (!target) return
    setDeleting(true)
    let deletedImages = 0
    let failedImages = 0
    try {
      await deleteFile(config, target.file.path, `delete post: ${target.file.path}`)
      for (const imgPath of selectedPaths) {
        try {
          await deleteFile(config, imgPath, `delete image: ${imgPath}`)
          deletedImages++
        } catch (err: any) {
          failedImages++
          if (isConflictError(err)) {
            toast.show('清理图片时远端已变更，已中止后续清理，请重新体检', 'error')
            break
          }
          console.warn(`清理图片失败，可能不存在: ${imgPath}`, err)
        }
      }
      setFiles(prev => prev.filter(item => item.path !== target.file.path))
      setDeleteTarget(null)
      toast.show(
        deletedImages > 0
          ? `文章已删除，并清理 ${deletedImages} 张图片${failedImages ? `（${failedImages} 张失败）` : ''}`
          : '文章已删除（保留图片）',
        failedImages ? 'error' : 'success',
      )
    } catch (e: any) {
      if (isConflictError(e)) {
        toast.show('删除失败：远端文件已变更，请刷新列表后重试', 'error')
      } else {
        toast.show(`删除失败：${e.message}`, 'error')
      }
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="page">
      <div className="content-col">
        <header className="page-header">
          <div>
            <h1 className="page-title">文章列表</h1>
            <p className="page-subtitle">{config.owner}/{config.repo} @ {config.branch}</p>
          </div>
          <div className="row">
            {repoCount > 1 && (
              <button className="btn btn--outline" onClick={onOpenSettings} title="切换或管理已保存的仓库">
                <FontAwesomeIcon icon={faGear} style={{ marginRight: 4 }} /> 切换仓库
              </button>
            )}
            <button className="btn btn--primary" onClick={handleNew}>
              <FontAwesomeIcon icon={faPlus} style={{ marginRight: 6 }} /> 新建
            </button>
            <button className="btn btn--outline" onClick={onOpenDrafts}>
              草稿箱{draftCount > 0 && <span className="badge badge--accent">{draftCount}</span>}
            </button>
            <button className="btn btn--outline" onClick={onOpenImages}>
              <FontAwesomeIcon icon={faImage} style={{ marginRight: 6 }} /> 资源库
            </button>
            <button className="btn btn--outline" onClick={onOpenAudit} title="检测失效图片与未引用资源">
              <FontAwesomeIcon icon={faHeartPulse} style={{ marginRight: 6 }} /> 体检
            </button>
            <button className="btn btn--ghost" onClick={onOpenSettings}>
              <FontAwesomeIcon icon={faGear} style={{ marginRight: 6 }} /> 设置
            </button>
            <button className="btn btn--ghost" onClick={onOpenHelp}>
              <FontAwesomeIcon icon={faCircleQuestion} style={{ marginRight: 6 }} /> 帮助
            </button>
            <button className="btn btn--ghost" onClick={onOpenAbout}>
              <FontAwesomeIcon icon={faCircleInfo} style={{ marginRight: 6 }} /> 关于
            </button>
          </div>
        </header>

        <div style={{ marginTop: 'var(--space-4)' }}>
          <ActionRunsPanel config={config} compact onOpenDetails={onOpenSettings} />
        </div>

        <div className="field" style={{ marginBottom: 'var(--space-4)' }}>
          <input 
            type="search" 
            className="input" 
            placeholder="搜索文章名称..." 
            value={search} 
            onChange={e => setSearch(e.target.value)} 
          />
        </div>

        {loading && <Spinner inline label="加载中…" />}
        {error && <div className="alert alert--error">{error}</div>}
        
        {!loading && !error && filteredFiles.length === 0 && (
          <div className="empty">{search ? '没有匹配的文章' : '没有找到 .md 文件'}</div>
        )}

        {filteredFiles.length > 0 && (
          <ul className="list">
            {filteredFiles.map(f => (
              <li key={f.path} className="list-item">
                <button className="list-item__main" onClick={() => onOpenFile(f.path)}>
                  <div className="list-row__title">{f.name}</div>
                </button>
                <button
                  className="btn btn--icon btn--ghost"
                  onClick={() => handleRename(f)}
                  disabled={actionLoading === f.path}
                  title="重命名"
                >
                  <FontAwesomeIcon icon={faPen} />
                </button>
                <button
                  className="btn btn--icon btn--danger-ghost"
                  onClick={() => handleDelete(f)}
                  disabled={actionLoading === f.path}
                  title="删除"
                >
                  {actionLoading === f.path ? '…' : <FontAwesomeIcon icon={faTrashCan} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <DeletePostDialog
        open={!!deleteTarget}
        postName={deleteTarget?.file.name || ''}
        images={deleteTarget?.images || []}
        loading={deleting}
        onConfirm={(paths) => void confirmDelete(paths)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}