import { useEffect, useState } from 'react'
import type { RepoConfig, FileItem } from '../types'
import { listMdFiles, deleteFile, renameFile, readFile, isConflictError } from '../lib/github'
import { listDrafts } from '../lib/draft'
import { useToast } from '../lib/toast'
import { Spinner } from '../components/Spinner'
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
}

export default function FileListPage({
  config, onOpenSettings, onOpenDrafts, onOpenImages, onOpenAudit, onOpenHelp, onOpenAbout, onOpenFile,
}: Props) {
  const toast = useToast()
  const [files, setFiles] = useState<FileItem[]>([])
  const [draftCount, setDraftCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    setDraftCount(listDrafts().length)
  }, [])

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

  async function handleDelete(f: FileItem) {
    // 👇 第一次询问：是否删除文章
    const step1 = window.confirm(`确定要删除《${f.name}》吗？此操作无法撤销。`)
    if (!step1) return // 用户点了取消，直接中止

    setActionLoading(f.path)
    try {
      // 1. 读取内容提取图片
      const { content } = await readFile(config, f.path)
      const imgRegex = /!\[.*?\]\((?![a-z]+:)([^)]+)\)/gi
      const matches = [...content.matchAll(imgRegex)]
      
      const imagesToDelete = Array.from(new Set(matches.map(m => {
        const src = m[1].trim()
        const fileName = src.split('/').pop()
        return fileName ? `${config.imageDir.replace(/\/+$/, '')}/${fileName}` : null
      }).filter(Boolean)))

      let needDeleteImages = false

      // 👇 第二次询问：是否连带删除图片
      if (imagesToDelete.length > 0) {
        needDeleteImages = window.confirm(
          `检测到该文章引用了 ${imagesToDelete.length} 张本地图片。\n\n点击「确定」将一并删除这些图片。\n点击「取消」则保留图片（适合图片被多篇文章共用的情况）。`
        )
      }

      toast.show('正在删除文章...', 'info')
      
      // 2. 删除文章
      await deleteFile(config, f.path, `delete post: ${f.path}`)
      
      // 3. 按需删除图片
      if (needDeleteImages) {
        toast.show('正在清理关联图片...', 'info')
        for (const imgPath of imagesToDelete) {
          try {
            await deleteFile(config, imgPath!, `delete image: ${imgPath}`)
          } catch (err) {
            console.warn(`清理图片失败，可能不存在: ${imgPath}`, err)
          }
        }
      }

      setFiles(prev => prev.filter(item => item.path !== f.path))
      
      if (needDeleteImages) {
        toast.show('文章及图片已删除', 'success')
      } else {
        toast.show('文章已删除（保留图片）', 'success')
      }
    } catch (e: any) {
      if (isConflictError(e)) {
        toast.show('删除失败：远端文件已变更，请刷新列表后重试', 'error')
      } else {
        toast.show(`删除失败：${e.message}`, 'error')
      }
    } finally {
      setActionLoading(null)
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
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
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

        <div className="field" style={{ marginTop: 'var(--space-5)', marginBottom: 'var(--space-4)' }}>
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
    </div>
  )
}