import { useState } from 'react'
import type { RepoConfig } from '../types'
import { defaultConfig, repoId } from '../lib/storage'
import { testConnection, fetchHexoConfig, listImages } from '../lib/github'
import { buildImageFallbackChain, probeImageUrl, FALLBACK_IMAGE_PROXIES } from '../lib/imagePaths'
import { useTheme } from '../lib/theme'
import { Spinner } from '../components/Spinner'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBookOpen, faBolt, faWandMagicSparkles, faRightFromBracket } from '@fortawesome/free-solid-svg-icons'

interface Props {
  initial: RepoConfig | null
  repos?: RepoConfig[]
  activeId?: string
  onSaved: (cfg: RepoConfig) => void
  onSwitchRepo?: (id: string) => void
  onRemoveRepo?: (id: string) => void
  onCancel?: () => void
  onHelp?: () => void
  onOpenCreateRepo: () => void
  onLogout?: () => void
}


export default function SettingsPage({
  initial, repos = [], activeId = '', onSaved, onSwitchRepo, onRemoveRepo,
  onCancel, onHelp, onOpenCreateRepo, onLogout,
}: Props) {
  const [cfg, setCfg] = useState<RepoConfig>(initial ?? defaultConfig)
  const [addingNew, setAddingNew] = useState(false)
  const [testing, setTesting] = useState(false)
  const [fetchingConfig, setFetchingConfig] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null)
  const [probing, setProbing] = useState(false)
  const [probeResult, setProbeResult] = useState<Array<{ name: string; ok: boolean; ms: number }> | null>(null)
  const [theme, setTheme] = useTheme()

  const set = <K extends keyof RepoConfig>(k: K, v: RepoConfig[K]) =>
    setCfg(prev => ({ ...prev, [k]: v }))

  async function handleTest() {
    setTesting(true)
    setResult(null)
    try {
      setResult({ ok: true, msg: await testConnection(cfg) })
    } catch (e: any) {
      setResult({ ok: false, msg: e.message })
    } finally {
      setTesting(false)
    }
  }

  /** 用仓库中真实的一张图片实测各条 raw / 代理链路在当前网络下是否可用 */
  async function handleProbe() {
    setProbing(true)
    setProbeResult(null)
    try {
      if (!cfg.owner || !cfg.repo || !cfg.branch) {
        setResult({ ok: false, msg: '请先填写仓库所有者、名称和分支' })
        return
      }
      const images = await listImages(cfg)
      if (images.length === 0) {
        setResult({ ok: false, msg: `图片目录「${cfg.imageDir}」下暂无图片，无法实测链路` })
        return
      }
      const chain = buildImageFallbackChain(images[0].url, cfg)
      const labels = [
        '直连 GitHub raw',
        ...(cfg.imageProxy ? ['自定义代理'] : []),
        ...(cfg.imageProxyFallback !== false ? FALLBACK_IMAGE_PROXIES.map((p, i) => `内置兜底 ${i + 1}（${new URL(p).host}）`) : []),
      ]
      setResult(null)
      setProbeResult(await Promise.all(chain.map(async (url, i) => {
        const start = Date.now()
        const ok = await probeImageUrl(url)
        return { name: labels[i] || `候选 ${i + 1}`, ok, ms: Date.now() - start }
      })))
    } catch (e: any) {
      setResult({ ok: false, msg: `链路检测失败：${e.message}` })
    } finally {
      setProbing(false)
    }
  }

  async function handleAutoFetch() {
    if (!cfg.token || !cfg.owner || !cfg.repo) {
      setResult({ ok: false, msg: '请先填写仓库所有者、名称和 PAT' })
      return
    }
    setFetchingConfig(true)
    setResult(null)
    try {
      const { root, postsPath, imageDir } = await fetchHexoConfig(cfg)
      setCfg(prev => ({ ...prev, root, postsPath, imageDir }))
      setResult({ ok: true, msg: `配置读取成功，Root 路径为: ${root}` })
    } catch (e: any) {
      setResult({ ok: false, msg: `读取失败：${e.message}` })
    } finally {
      setFetchingConfig(false)
    }
  }

  async function handleSave() {
    if (!cfg.token.trim()) {
      setResult({ ok: false, msg: 'PAT 不能为空' })
      return
    }
    try {
      setAddingNew(false)
      onSaved(cfg)
    } catch (e: any) {
      setResult({ ok: false, msg: `保存失败：${e.message}` })
    }
  }

  return (
    <div className="settings-page">
      <div className="content-col">
        <header className="settings-header">
          <h1 className="settings-title">{addingNew ? '添加仓库' : '仓库配置'}</h1>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button className="btn btn--outline" onClick={onOpenCreateRepo}>
              <FontAwesomeIcon icon={faWandMagicSparkles} style={{ marginRight: 6 }} /> 一键建站
            </button>
            <button className="btn btn--ghost" onClick={onHelp}>
              <FontAwesomeIcon icon={faBookOpen} style={{ marginRight: 6 }} /> 帮助
            </button>
          </div>
        </header>

        {/* 多仓库列表：切换 / 删除 / 新增 */}
        {repos.length > 0 && (
          <section className="settings-group" style={{ marginBottom: 'var(--space-5)' }}>
            <div className="settings-group__label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-2)' }}>
              <span>已保存的仓库（{repos.length}）</span>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => { setCfg({ ...defaultConfig }); setAddingNew(true); setResult(null); setProbeResult(null) }}
              >
                + 添加仓库
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {repos.map(r => {
                const id = repoId(r)
                const active = !addingNew && id === activeId
                return (
                  <div
                    key={id}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap',
                      padding: 'var(--space-2) var(--space-3)', borderRadius: 'var(--radius-sm)',
                      border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                      background: active ? 'var(--accent-soft)' : 'var(--surface)',
                    }}
                  >
                    <span style={{ flex: 1, fontWeight: active ? 600 : 400, fontSize: 'var(--text-sm)' }}>
                      {r.owner}/{r.repo}
                    </span>
                    {active && <span className="badge badge--accent">当前</span>}
                    {!active && onSwitchRepo && (
                      <button type="button" className="btn btn--outline" onClick={() => onSwitchRepo(id)}>
                        切换
                      </button>
                    )}
                    {onRemoveRepo && (
                      <button
                        type="button"
                        className="btn btn--ghost"
                        style={{ color: 'var(--danger)' }}
                        title="移除该仓库及其本机凭据（草稿保留）"
                        onClick={() => {
                          if (window.confirm(`确定移除 ${r.owner}/${r.repo} 及其本机凭据吗？草稿会保留。`)) onRemoveRepo(id)
                        }}
                      >
                        移除
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* 👇 首次使用引导横幅 */}
        {!initial && (
          <div className="alert alert--info" style={{ marginBottom: 'var(--space-5)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)', background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent)' }}>
            <div>
              <b style={{ fontSize: 'var(--text-base)' }}>还没有博客仓库？</b>
              <div className="text-sm" style={{ marginTop: 4, opacity: 0.9 }}>
                无需本地环境，App 可为你直接生成标准 Hexo 源码、工作流并自动部署。
              </div>
            </div>
            <button className="btn btn--primary" onClick={onOpenCreateRepo}>
              <FontAwesomeIcon icon={faWandMagicSparkles} style={{ marginRight: 6 }} /> 立即一键建站
            </button>
          </div>
        )}

        {/* 外观 */}
        <section className="settings-group">
          <div className="settings-group__label">外观</div>
          <div className="settings-row">
            <div>
              <div style={{ fontWeight: 500 }}>主题</div>
              <div className="settings-row__hint">选择界面配色方案</div>
            </div>
            <div className="segmented" role="group" aria-label="主题">
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
              >
                浅色
              </button>
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
              >
                深色
              </button>
              <button
                type="button"
                aria-pressed={theme === 'system'}
                onClick={() => setTheme('system')}
              >
                跟随系统
              </button>
            </div>
          </div>
        </section>

        {/* 1. 基础信息 */}
        <section className="settings-group">
          <div className="settings-group__label">基础信息</div>
          <p className="field__hint" style={{ marginBottom: 'var(--space-4)' }}>
            请先填写仓库基本信息，点击下方按钮可自动读取 _config.yml 补全路径。
          </p>
          <Field label="Owner" value={cfg.owner} onChange={v => set('owner', v)} />
          <Field label="仓库名" value={cfg.repo} onChange={v => set('repo', v)} />
          <Field label="分支" value={cfg.branch} onChange={v => set('branch', v)} />
          <Field
            label="PAT"
            type="password"
            value={cfg.token}
            onChange={v => set('token', v)}
            hint="Fine-grained token，仅勾选目标仓库。日常写作只需 Contents + Workflow；一键建站另需 Administration + Pages。建议设置过期时间。编辑已保存仓库时留空表示沿用原 PAT。"
          />
          <Field label="博客域名" value={cfg.pagesBaseUrl} onChange={v => set('pagesBaseUrl', v)} hint="例如 https://username.github.io" />
        </section>

        <div style={{ marginBottom: 'var(--space-4)' }}>
          <button className="btn btn--primary" onClick={handleAutoFetch} disabled={fetchingConfig} style={{ width: '100%' }}>
            <FontAwesomeIcon icon={faBolt} style={{ marginRight: 6 }} />
            {fetchingConfig ? '正在读取配置…' : '自动读取 _config.yml 补全路径'}
          </button>
        </div>

        {/* 2. 路径与 URL */}
        <section className="settings-group">
          <div className="settings-group__label">高级路径配置</div>
          <Field label="文章目录" value={cfg.postsPath} onChange={v => set('postsPath', v)} />
          <Field label="图片目录" value={cfg.imageDir} onChange={v => set('imageDir', v)} />
          <Field label="图片 URL 前缀" value={cfg.imageUrlPrefix} onChange={v => set('imageUrlPrefix', v)} hint="例如 /img" />
          <Field label="Root 路径" value={cfg.root} onChange={v => set('root', v)} hint="Hexo 部署路径，例如 /blog/ 或 /" />
          <Field
            label="图片代理（可选）"
            value={cfg.imageProxy || ''}
            onChange={v => set('imageProxy', v)}
            hint="留空即优先直连 GitHub raw。可填可信代理前缀（如 https://example.com）、{url} 完整地址模板，或 {owner}/{repo}@{branch}/{path} 路径模板。仅在直连失败后启用。"
          />

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', cursor: 'pointer', marginTop: 'var(--space-2)' }}>
            <input
              type="checkbox"
              checked={cfg.imageProxyFallback !== false}
              onChange={e => set('imageProxyFallback', e.target.checked)}
            />
            直连失败时自动尝试内置代理兜底
          </label>
          <p className="field__hint" style={{ marginTop: 4 }}>
            开启后，仅当 raw 直连失败才会按顺序尝试内置代理；关闭则完全直连、不请求任何第三方中转。
          </p>

          <button
            type="button"
            className="btn btn--outline"
            onClick={handleProbe}
            disabled={probing}
            style={{ width: '100%', marginTop: 'var(--space-3)' }}
          >
            {probing ? <Spinner size="sm" inline label="正在检测链路…" /> : '检测图片链路可用性'}
          </button>
          {probeResult && (
            <div style={{ marginTop: 'var(--space-2)', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {probeResult.map(r => (
                <div key={r.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-xs)', color: r.ok ? 'var(--success)' : 'var(--danger)' }}>
                  <span>{r.ok ? '✓' : '✕'} {r.name}</span>
                  <span>{r.ok ? `${r.ms}ms` : '不可用 / 超时'}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {result && <div className={`alert ${result.ok ? 'alert--success' : 'alert--error'}`}>{result.msg}</div>}

        <div className="settings-actions">
          <button className="btn btn--primary" onClick={handleSave}>保存并进入</button>
          <button className="btn btn--outline" onClick={handleTest} disabled={testing}>
            {testing ? <Spinner size="sm" inline label="测试中…" /> : '测试连接'}
          </button>
          {onCancel && <button className="btn btn--ghost" onClick={onCancel}>取消</button>}
        </div>

        {/* P0-1：退出当前仓库，清除其本机加密凭据 */}
        {initial && !addingNew && onLogout && (
          <div style={{ marginTop: 'var(--space-6)', paddingTop: 'var(--space-4)', borderTop: '1px solid var(--border)' }}>
            <button
              className="btn btn--ghost"
              style={{ color: 'var(--error, #e5484d)' }}
              onClick={() => {
                if (window.confirm('将清除当前仓库的本机 PAT 与配置（其他仓库不受影响，草稿保留），确定继续？')) onLogout()
              }}
            >
              <FontAwesomeIcon icon={faRightFromBracket} style={{ marginRight: 6 }} /> 退出当前仓库并清除其凭据
            </button>
            <p className="field__hint" style={{ marginTop: 6 }}>
              PAT 已按仓库加密存储于本机，不会上传。退出后需重新填写才能使用该仓库。
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  hint,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  hint?: string
}) {
  return (
    <div className="field">
      <label className="field__label">{label}</label>
      <input
        className="input"
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  )
}