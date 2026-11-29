import { useState } from 'react'
import type { RepoConfig } from '../types'
import { initHexoRepo, triggerSetupWorkflow, setupRepoAfterCreate, injectWorkflowsToRepo } from '../lib/github'
import { THEME_MARKET, ThemeOption } from '../data/themes'
import { useToast } from '../lib/toast'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faWandMagicSparkles, faArrowLeft, faCode } from '@fortawesome/free-solid-svg-icons'

interface Props {
  initial: RepoConfig | null
  onBack: () => void
  onCreated: (newConfig: RepoConfig) => void
}

export default function CreateRepoPage({ initial, onBack, onCreated }: Props) {
  const toast = useToast()
  
  const [owner, setOwner] = useState(initial?.owner || '')
  const [token, setToken] = useState(initial?.token || '')
  const [repoName, setRepoName] = useState(initial?.repo || 'my-blog')
  const [selectedTheme, setSelectedTheme] = useState<ThemeOption>(THEME_MARKET[1])
  
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isDevMode, setIsDevMode] = useState(false)

  async function handleCreate() {
    if (!owner.trim() || !token.trim() || !repoName.trim()) {
      setError('请填写完整信息')
      return
    }
    const safeName = repoName.trim().replace(/[^a-zA-Z0-9_-]/g, '-')

    setLoading(true)
    setError(null)
    try {
      const tmpConfig: RepoConfig = {
        ...(initial || {}),
        owner: owner.trim(),
        token: token.trim(),
        repo: safeName,
        branch: 'dev',
        root: `/${safeName}/`,
        postsPath: 'source/_posts',
        imageDir: 'source/images',
        imageUrlPrefix: '/img',
        pagesBaseUrl: `https://${owner.trim()}.github.io/${safeName}`,
      } as RepoConfig

      if (!isDevMode) {
        toast.show('正在创建仓库并推入基础骨架…', 'info')
        await initHexoRepo(tmpConfig, safeName)
      } else {
        toast.show('开发者模式：检测目标仓库…', 'info')
        // 获取现有仓库的默认分支
        const repoRes = await fetch(`https://api.github.com/repos/${owner.trim()}/${safeName}`, {
          headers: { Authorization: `Bearer ${token.trim()}`, Accept: 'application/vnd.github+json' }
        })
        if (!repoRes.ok) throw new Error('目标仓库不存在，请检查名称')
        const repoData = await repoRes.json()
        
        // 把当前配置的分支对齐到现有的分支
        tmpConfig.branch = repoData.default_branch
        tmpConfig.root = `/${safeName}/`

        // 强制刷新工作流
        toast.show('正在注入最新工作流…', 'info')
        await injectWorkflowsToRepo(tmpConfig, safeName, tmpConfig.branch)
      }

      // 配置 Pages 和 Actions 权限
      toast.show('正在配置 Pages 权限…', 'info')
      await setupRepoAfterCreate(tmpConfig, safeName)

      // 等待 2 秒让 GitHub 后台索引新的 workflow 文件
      await new Promise(r => setTimeout(r, 2000))

      // 触发 Setup 工作流
      toast.show('正在配置主题环境，请稍候…', 'info')
      await triggerSetupWorkflow(tmpConfig, safeName, selectedTheme.id)

      toast.show('操作成功！请在 Actions 中查看构建进度（约 2 分钟）', 'success')
      onCreated(tmpConfig)
    } catch (e: any) {
      setError(e.message)
      toast.show(`失败：${e.message}`, 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page">
      <div className="content-col">
        <header className="page-header page-header--back">
          <button className="btn btn--icon btn--ghost" onClick={onBack}>
            <FontAwesomeIcon icon={faArrowLeft} />
          </button>
          <h1 className="page-title" style={{ flex: 1 }}>一键建站</h1>
        </header>

        <div className="card">
          <p className="text-secondary text-sm" style={{ marginBottom: 'var(--space-4)' }}>
            直接创建全新的 Hexo 基础仓库，并通过 GitHub Actions 自动安装主题与依赖。
          </p>

          <div className="field">
            <label className="field__label">GitHub 用户名</label>
            <input className="input" value={owner} onChange={e => setOwner(e.target.value)} />
          </div>
          <div className="field">
            <label className="field__label">PAT</label>
            <input className="input" type="password" value={token} onChange={e => setToken(e.target.value)} />
          </div>
          <div className="field">
            <label className="field__label">目标仓库名称</label>
            <input className="input" value={repoName} onChange={e => setRepoName(e.target.value)} />
          </div>
          <div className="field">
            <label className="field__label">选择主题</label>
            <select 
              className="input" 
              value={selectedTheme.id} 
              onChange={e => setSelectedTheme(THEME_MARKET.find(t => t.id === e.target.value)!)}
            >
              {THEME_MARKET.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>

          <details style={{ marginTop: 'var(--space-4)', padding: 'var(--space-3)', background: 'var(--surface-hover)', borderRadius: 'var(--radius-sm)' }}>
            <summary style={{ cursor: 'pointer', fontSize: 13, color: 'var(--text-secondary)', outline: 'none' }}>
              <FontAwesomeIcon icon={faCode} /> 开发者选项
            </summary>
            <div style={{ marginTop: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input type="checkbox" checked={isDevMode} onChange={e => setIsDevMode(e.target.checked)} />
                不新建仓库，直接覆盖现有的目标仓库
              </label>
            </div>
          </details>

          {error && <div className="alert alert--error" style={{ marginTop: 'var(--space-4)' }}>{error}</div>}

          <button className="btn btn--primary" onClick={handleCreate} disabled={loading} style={{ width: '100%', marginTop: 'var(--space-4)' }}>
            <FontAwesomeIcon icon={faWandMagicSparkles} style={{ marginRight: 6 }} />
            {loading ? '处理中…' : isDevMode ? '覆盖并初始化' : '开始生成'}
          </button>
        </div>
      </div>
    </div>
  )
}