import { useState } from 'react'
import type { RepoConfig } from '../types'
import {
  initHexoRepo, populateHexoFiles, triggerSetupWorkflow, setupRepoAfterCreate, backupBeforeOverwrite,
} from '../lib/github'
import { THEME_MARKET, ThemeOption } from '../data/themes'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Spinner } from '../components/Spinner'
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
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)
  const [safeName, setSafeName] = useState('')

  function handleCreate() {
    if (!owner.trim() || !token.trim() || !repoName.trim()) {
      setError('请填写完整信息')
      return
    }
    setSafeName(repoName.trim().replace(/[^a-zA-Z0-9_-]/g, '-'))

    // P0-4: 覆盖现有仓库属不可逆高危操作，必须先二次确认
    if (isDevMode) {
      setError(null)
      setConfirmOverwrite(true)
      return
    }
    void runCreate(false)
  }

  async function runCreate(overwrite: boolean) {
    const name = safeName
    setLoading(true)
    setError(null)
    try {
      const tmpConfig: RepoConfig = {
        ...(initial || {}),
        owner: owner.trim(),
        token: token.trim(),
        repo: name,
        branch: 'dev',
        root: `/${name}/`,
        postsPath: 'source/_posts',
        imageDir: 'source/images',
        imageUrlPrefix: '/img',
        pagesBaseUrl: `https://${owner.trim()}.github.io/${name}`,
      } as RepoConfig

      if (!overwrite) {
        toast.show('正在创建仓库并推入基础骨架…', 'info')
        await initHexoRepo(tmpConfig, name)
      } else {
        // P0-4: 覆盖前先为当前分支自动创建备份分支，再执行强制覆盖
        toast.show('正在为现有分支创建备份…', 'info')
        const backups = await backupBeforeOverwrite(tmpConfig, name, 'dev')
        toast.show(`覆盖前已备份分支：${backups.join('、')}`, 'info')

        toast.show('开发者模式：正在覆盖现有仓库内容…', 'info')
        await populateHexoFiles(tmpConfig, name, 'dev', true)
      }

      // 配置 Pages 和 Actions 权限
      toast.show('正在配置 Pages 权限…', 'info')
      await setupRepoAfterCreate(tmpConfig, name)

      // 等待 2 秒让 GitHub 后台索引新的 workflow 文件
      await new Promise(r => setTimeout(r, 2000))

      // 触发 Setup 工作流
      toast.show('正在配置主题环境，请稍候…', 'info')
      await triggerSetupWorkflow(tmpConfig, name, selectedTheme.id)

      toast.show('初始化指令已发送！构建约需 2 分钟，稍后请访问你的博客链接。', 'success')
      onCreated(tmpConfig)
    } catch (e: any) {
      setError(e.message)
      toast.show(`失败：${e.message}`, 'error')
    } finally {
      setLoading(false)
      setConfirmOverwrite(false)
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
              {isDevMode && (
                <p className="text-danger text-xs" style={{ marginTop: 8, lineHeight: 1.5 }}>
                  覆盖前会自动创建备份分支，并需二次确认；目标分支的现有内容将被清空重建。
                </p>
              )}
            </div>
          </details>

          {error && <div className="alert alert--error" style={{ marginTop: 'var(--space-4)' }}>{error}</div>}

          <button className="btn btn--primary" onClick={handleCreate} disabled={loading} style={{ width: '100%', marginTop: 'var(--space-4)' }}>
            {loading ? <Spinner size="sm" inline label="处理中…" /> : (
              <>
                <FontAwesomeIcon icon={faWandMagicSparkles} style={{ marginRight: 6 }} />
                {isDevMode ? '覆盖并初始化' : '开始生成'}
              </>
            )}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOverwrite}
        title="确认覆盖现有仓库？"
        description={`即将覆盖 ${owner.trim()}/${safeName}，此操作会影响该仓库的现有内容。`}
        bullets={[
          '覆盖前自动为当前默认分支与 dev 分支创建备份分支（可在 GitHub 分支列表恢复）',
          '清空并重建 dev 分支的文件结构与工作流，原提交历史保留但内容被替换',
          '将仓库默认分支切换为 dev；重新配置 Pages 并触发主题安装工作流',
        ]}
        confirmText="我已了解，备份并覆盖"
        requireInput={safeName}
        inputLabel="请输入目标仓库名以确认"
        loading={loading}
        onConfirm={() => void runCreate(true)}
        onCancel={() => setConfirmOverwrite(false)}
      />
    </div>
  )
}