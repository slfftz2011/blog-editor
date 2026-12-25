import { useEffect, useRef, useState } from 'react'
import type { RepoConfig } from '../types'
import { readFile, writeFile, writeFileForce, uploadBinaryFile, isConflictError } from '../lib/github'
import { pickImage } from '../lib/camera'
import { saveDraft, loadDraft, clearDraft } from '../lib/draft'
import { useToast } from '../lib/toast'
import MarkdownEditor, { EditorApi } from '../components/MarkdownEditor'
import MarkdownPreview from '../components/MarkdownPreview'
import { MarkdownToolbar, KeypadToolbar } from '../components/EditorToolbar'
import FrontmatterModal from '../components/FrontmatterModal'
import { Spinner } from '../components/Spinner'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { 
  faArrowLeft, faSliders, faImage, 
  faFloppyDisk, faCamera, faImages 
} from '@fortawesome/free-solid-svg-icons'

interface Props {
  config: RepoConfig
  path: string
  isNew: boolean
  onBack: () => void
  onSaved: () => void
}

type Mode = 'edit' | 'preview' | 'split'

function formatNow(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

const NEW_TEMPLATE = `---\ntitle: 新文章\ndate: ${formatNow()}\ntags:\n---\n\n`

export default function EditorPage({ config, path, isNew, onBack, onSaved }: Props) {
  const toast = useToast()
  const [content, setContent] = useState(isNew ? NEW_TEMPLATE : '')
  const [sha, setSha] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(!isNew)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [mode, setMode] = useState<Mode>('edit')
  const [draftPrompt, setDraftPrompt] = useState<{ content: string; savedAt: number } | null>(null)
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null)
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false)
  const [showMeta, setShowMeta] = useState(false)
  const [showImgMenu, setShowImgMenu] = useState(false)
  const checkIsWideScreen = () => {
    return window.innerWidth >= 600 || window.innerWidth > window.innerHeight * 1.2;
  }
  const [isWideScreen, setIsWideScreen] = useState(checkIsWideScreen)
  const [pendingImages, setPendingImages] = useState<{ id: string, base64: string }[]>([])

  const editorApi = useRef<EditorApi | null>(null)
  const baselineRef = useRef<string | null>(isNew ? NEW_TEMPLATE : null)
  const contentRef = useRef(content)
  contentRef.current = content

  useEffect(() => {
    const onResize = () => setIsWideScreen(checkIsWideScreen())
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [])

  useEffect(() => {
    if (isKeyboardOpen && !isWideScreen && mode === 'split') {
      setMode('edit')
    }
  }, [isKeyboardOpen, isWideScreen, mode])

  useEffect(() => {
    if (isNew) {
      const draft = loadDraft(path)
      if (draft && draft.content !== NEW_TEMPLATE) {
        setDraftPrompt({ content: draft.content, savedAt: draft.savedAt })
      }
      return
    }
    let cancelled = false
    setLoading(true)
    readFile(config, path)
      .then(({ content: remote, sha }) => {
        if (cancelled) return
        setContent(remote)
        setSha(sha)
        baselineRef.current = remote
        const draft = loadDraft(path)
        if (draft && draft.content !== remote) {
          setDraftPrompt({ content: draft.content, savedAt: draft.savedAt })
        }
      })
      .catch(e => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [config, path, isNew])

  useEffect(() => {
    if (loading) return
    if (baselineRef.current === null) return
    if (content === baselineRef.current) return
    const t = setTimeout(() => {
      saveDraft(path, content, isNew)
      setDraftSavedAt(Date.now())
    }, 800)
    return () => clearTimeout(t)
  }, [content, path, isNew, loading])

  function getMarkdownImagePath(filename: string) {
    const cleanRoot = config.root.endsWith('/') ? config.root.slice(0, -1) : config.root
    const cleanImgPrefix = config.imageUrlPrefix.startsWith('/') ? config.imageUrlPrefix.slice(1) : config.imageUrlPrefix
    return `${cleanRoot}/${cleanImgPrefix}/${filename}`
  }

  async function handleInsertImage(source: 'camera' | 'gallery') {
    setShowImgMenu(false) // 关闭菜单
    setError(null)
    setUploading(true)
    try {
      const base64 = await pickImage(source)
      if (!base64) {
        setUploading(false)
        return
      }
      
      const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      setPendingImages(prev => [...prev, { id, base64 }])
      
      const imageUrl = getMarkdownImagePath(`${id}.jpg`)
      const markdown = `![image](${imageUrl})`
      
      editorApi.current?.insert(markdown)
      editorApi.current?.focus()
      
      toast.show('图片已插入（将在保存时上传）', 'info')
    } catch (e: any) {
      setError(`图片处理失败：${e.message}`)
      toast.show(`图片处理失败：${e.message}`, 'error')
    } finally {
      setUploading(false)
    }
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    setConflict(false)
    try {
      let finalContent = content
      if (pendingImages.length > 0) {
        toast.show('正在上传图片...', 'info')
        for (const img of pendingImages) {
          const imagePath = `${config.imageDir.replace(/\/+$/, '')}/${img.id}.jpg`
          await uploadBinaryFile(config, imagePath, img.base64, `upload image: ${img.id}.jpg`)
        }
        setPendingImages([])
      }

      const message = isNew ? `new post: ${path}` : `update: ${path}`
      await writeFile(config, path, finalContent, message, sha)
      const fresh = await readFile(config, path)
      setSha(fresh.sha)
      baselineRef.current = finalContent
      clearDraft(path)
      setDraftSavedAt(null)
      setSavedAt(Date.now())
      toast.show('已提交到 GitHub', 'success')
      onSaved()
    } catch (e: any) {
      if (isConflictError(e)) {
        // P0-3: 先把本地内容强制落草稿保底，再让用户选择处理方式，绝不直接丢弃
        saveDraft(path, content, isNew)
        setDraftSavedAt(Date.now())
        setConflict(true)
        toast.show('远端已变更，本地内容已暂存为草稿，请选择处理方式', 'error')
      } else {
        setError(e.message)
        toast.show(`保存失败：${e.message}`, 'error')
      }
    } finally {
      setSaving(false)
    }
  }

  // P0-3 冲突处理 1：放弃本地改动，重新加载远端最新版本
  async function handleConflictReload() {
    setSaving(true)
    try {
      const { content: remote, sha: freshSha } = await readFile(config, path)
      setContent(remote)
      setSha(freshSha)
      baselineRef.current = remote
      clearDraft(path)
      setDraftSavedAt(null)
      setConflict(false)
      setError(null)
      toast.show('已加载远端最新版本（本地改动已放弃）', 'info')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  // P0-3 冲突处理 2：以本地内容为准，重新取最新 SHA 后强制覆盖远端
  async function handleConflictForce() {
    setSaving(true)
    try {
      const message = `update (resolve conflict): ${path}`
      await writeFileForce(config, path, content, message)
      const fresh = await readFile(config, path)
      setSha(fresh.sha)
      baselineRef.current = content
      clearDraft(path)
      setDraftSavedAt(null)
      setConflict(false)
      setError(null)
      setSavedAt(Date.now())
      toast.show('已按本地内容覆盖远端', 'success')
      onSaved()
    } catch (e: any) {
      setError(e.message)
      toast.show(`覆盖失败：${e.message}`, 'error')
    } finally {
      setSaving(false)
    }
  }

  // P0-3 冲突处理 3：保留本地草稿，退出编辑页稍后处理
  function handleConflictKeepDraft() {
    saveDraft(path, content, isNew)
    setDraftSavedAt(Date.now())
    setConflict(false)
    toast.show('本地内容已存入草稿箱，可稍后从草稿箱恢复', 'info')
    onBack()
  }

  if (loading) return <div className="editor-shell"><div className="empty"><Spinner label="加载中…" /></div></div>

  const showToolbar = mode !== 'preview'

  return (
    <div className="editor-shell">
      <div className="editor-header">
        <button className="btn btn--icon btn--ghost" onClick={onBack} title="返回">
          <FontAwesomeIcon icon={faArrowLeft} />
        </button>
        
        <span className="editor-path">{path}</span>
        
        <button className="btn btn--icon btn--outline" onClick={() => setShowMeta(true)} title="属性">
          <FontAwesomeIcon icon={faSliders} />
        </button>
        
        {/* 合并的图片入口 */}
        <div style={{ position: 'relative', flex: '0 0 auto' }}>
          <button className="btn btn--icon btn--outline" onClick={() => setShowImgMenu(!showImgMenu)} disabled={uploading} title="插入图片">
            <FontAwesomeIcon icon={faImage} />
          </button>
          {showImgMenu && (
            <div style={{
              position: 'absolute', top: '100%', right: 0, marginTop: 4,
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)', boxShadow: 'var(--shadow-md)',
              zIndex: 10, display: 'flex', flexDirection: 'column', minWidth: 120
            }}>
              <button className="btn btn--ghost" onClick={() => handleInsertImage('camera')} style={{ padding: '8px 12px', justifyContent: 'flex-start' }}>
                <FontAwesomeIcon icon={faCamera} style={{ marginRight: 8 }} /> 拍照
              </button>
              <button className="btn btn--ghost" onClick={() => handleInsertImage('gallery')} style={{ padding: '8px 12px', justifyContent: 'flex-start' }}>
                <FontAwesomeIcon icon={faImages} style={{ marginRight: 8 }} /> 相册
              </button>
            </div>
          )}
        </div>

        <button className="btn btn--icon btn--primary" onClick={handleSave} disabled={saving} title={saving ? '保存中…' : '保存'}>
          {saving ? <Spinner size="sm" /> : <FontAwesomeIcon icon={faFloppyDisk} />}
        </button>
      </div>

      {draftPrompt && (
        <div className="draft-prompt">
          <span className="draft-prompt__text">发现 {formatRelative(draftPrompt.savedAt)} 的草稿</span>
          <button className="btn btn--primary" onClick={() => { setContent(draftPrompt.content); setDraftPrompt(null) }}>恢复</button>
          <button className="btn btn--outline" onClick={() => { clearDraft(path); setDraftPrompt(null); setDraftSavedAt(null) }}>丢弃</button>
        </div>
      )}

      <div className="mode-bar">
        <div className="segmented" role="group">
          <button aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}>编辑</button>
          <button aria-pressed={mode === 'preview'} onClick={() => setMode('preview')}>预览</button>
          {isWideScreen && <button aria-pressed={mode === 'split'} onClick={() => setMode('split')}>分屏</button>}
        </div>
        {savedAt && <span className="mode-bar__status mode-bar__status--saved">已保存</span>}
        {draftSavedAt && !savedAt && <span className="mode-bar__status">草稿已暂存</span>}
      </div>

      {showToolbar && <MarkdownToolbar api={() => editorApi.current} />}
      {conflict && (
        <div className="conflict-banner">
          <div className="conflict-banner__title">保存冲突：远端文件已变更</div>
          <div className="conflict-banner__desc">
            其他设备或网页修改了这篇文章，直接保存会覆盖对方改动。本地内容已暂存为草稿，请选择处理方式：
          </div>
          <div className="conflict-banner__actions">
            <button className="btn btn--primary" onClick={handleConflictReload} disabled={saving}>重新加载远端</button>
            <button className="btn btn--outline" onClick={handleConflictForce} disabled={saving}>强制覆盖</button>
            <button className="btn btn--ghost" onClick={handleConflictKeepDraft} disabled={saving}>保留草稿退出</button>
          </div>
        </div>
      )}
      {error && <div className="editor-error">{error}</div>}

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {mode === 'edit' && <MarkdownEditor value={content} onChange={setContent} onReady={api => (editorApi.current = api)} />}
        {mode === 'preview' && <MarkdownPreview config={config} content={content} pendingImages={pendingImages} />}
        {mode === 'split' && (
          <div className="split-container">
            <div className="split-pane">
              <MarkdownEditor value={content} onChange={setContent} onReady={api => (editorApi.current = api)} />
            </div>
            {(!isKeyboardOpen || isWideScreen) && (
              <div className="split-pane">
                <MarkdownPreview config={config} content={content} pendingImages={pendingImages} />
              </div>
            )}
          </div>
        )}
      </div>
      
      <KeypadToolbar api={() => editorApi.current} />
      
      <FrontmatterModal 
        isOpen={showMeta} content={content} onClose={() => setShowMeta(false)}
        onSave={(newContent) => { setContent(newContent); toast.show('属性已更新', 'info') }}
      />
    </div>
  )
}

function formatRelative(ts: number): string {
  const diff = Date.now() - ts
  const m = Math.floor(diff / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${m} 分钟前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小时前`
  return `${Math.floor(h / 24)} 天前`
}