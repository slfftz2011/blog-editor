import { useState, useEffect } from 'react'
import { App as CapApp } from '@capacitor/app' // 👈 引入 Capacitor 拦截
import { Capacitor } from '@capacitor/core'
import { loadConfig, saveConfig, clearCredentials } from './lib/storage'
import type { RepoConfig } from './types'
import SettingsPage from './pages/SettingsPage'
import FileListPage from './pages/FileListPage'
import EditorPage from './pages/EditorPage'
import DraftsPage from './pages/DraftsPage'
import HelpPage from './pages/HelpPage'
import AboutPage from './pages/AboutPage'
import ImageListPage from './pages/ImageListPage'
import CreateRepoPage from './pages/CreateRepoPage'
import AuditPage from './pages/AuditPage'
import { Spinner } from './components/Spinner'

type BackTo = 'files' | 'drafts'

type Page =
  | { name: 'settings' }
  | { name: 'files' }
  | { name: 'drafts' }
  | { name: 'images' }
  | { name: 'help'; from: 'files' | 'settings' }
  | { name: 'about' }
  | { name: 'create-repo' }
  | { name: 'audit' }
  | { name: 'editor'; path: string; isNew: boolean; backTo: BackTo }

// =============== 状态与 URL Hash 互转 ===============
function getHashFromPage(page: Page): string {
  switch (page.name) {
    case 'files': return '#/files'
    case 'settings': return '#/settings'
    case 'drafts': return '#/drafts'
    case 'images': return '#/images'
    case 'about': return '#/about'
    case 'create-repo': return '#/create-repo'
    case 'audit': return '#/audit'
    case 'help': return `#/help?from=${page.from}`
    case 'editor': return `#/editor?path=${encodeURIComponent(page.path)}&isNew=${page.isNew}&backTo=${page.backTo}`
    default: return '#/files'
  }
}

function getPageFromHash(hash: string, hasConfig: boolean): Page {
  const defaultPage: Page = hasConfig ? { name: 'files' } : { name: 'settings' }
  if (!hash || hash === '#' || hash === '#/') return defaultPage
  
  const url = new URL(window.location.href)
  const path = url.hash.split('?')[0]
  const params = new URLSearchParams(url.hash.split('?')[1] || '')
  
  switch (path) {
    case '#/files': return { name: 'files' }
    case '#/settings': return { name: 'settings' }
    case '#/drafts': return { name: 'drafts' }
    case '#/images': return { name: 'images' }
    case '#/about': return { name: 'about' }
    case '#/create-repo': return { name: 'create-repo' }
    case '#/audit': return { name: 'audit' }
    case '#/help': return { name: 'help', from: (params.get('from') as any) || 'files' }
    case '#/editor':
      return {
        name: 'editor',
        path: params.get('path') || '',
        isNew: params.get('isNew') === 'true',
        backTo: (params.get('backTo') as BackTo) || 'files',
      }
    default: return defaultPage
  }
}
// ====================================================

export default function App() {
  const [config, setConfig] = useState<RepoConfig | null>(null)
  const [booting, setBooting] = useState(true)

  // 初始化时直接从 Hash 读取（防止刷新丢失状态）
  const [page, setPage] = useState<Page>(() => getPageFromHash(window.location.hash, false))
  const [refreshKey, setRefreshKey] = useState(0)

  // 0. 异步解密加载配置（token 加密存储，读取需 await）
  useEffect(() => {
    let alive = true
    loadConfig().then(c => {
      if (!alive) return
      const hasCfg = !!c.token
      setConfig(hasCfg ? c : null)
      setPage(getPageFromHash(window.location.hash, hasCfg))
      setBooting(false)
    })
    return () => { alive = false }
  }, [])

  // 1. 监听 Hash 变化（应用内返回按钮、浏览器侧滑、APK侧滑）
  useEffect(() => {
    if (booting) return
    const handleUrlChange = () => {
      setPage(getPageFromHash(window.location.hash, !!config))
      setRefreshKey(k => k + 1)
    }
    window.addEventListener('popstate', handleUrlChange)
    window.addEventListener('hashchange', handleUrlChange)

    // 确保初始有 hash
    if (!window.location.hash) {
      window.history.replaceState(null, '', getHashFromPage(page))
    }

    return () => {
      window.removeEventListener('popstate', handleUrlChange)
      window.removeEventListener('hashchange', handleUrlChange)
    }
  }, [config, booting])

  // 2. 拦截 Android APK 的物理返回键/侧滑
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const backListener = CapApp.addListener('backButton', () => {
      // 如果当前不是首页，由浏览器负责 history.back()，触发 popstate
      if (window.location.hash && window.location.hash !== '#/files' && window.location.hash !== '#/settings') {
        window.history.back()
      } else {
        // 在首页才真的退出 App
        CapApp.exitApp()
      }
    })
    return () => {
      backListener.then((l: any) => l.remove())
    }
  }, [])

  // 统一的页面跳转方法
  function navigate(newPage: Page, replace = false) {
    const hash = getHashFromPage(newPage)
    if (window.location.hash === hash) return
    if (replace) {
      window.history.replaceState(null, '', hash)
      setPage(newPage)
    } else {
      window.history.pushState(null, '', hash)
      setPage(newPage)
    }
  }

  function openEditor(path: string, isNew: boolean, backTo: BackTo) {
    navigate({ name: 'editor', path, isNew, backTo })
  }

  // 启动解密未完成前显示占位，避免误跳到设置页或出现闪烁
  if (booting) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <Spinner size="lg" label="正在加载…" />
      </div>
    )
  }

  if (page.name === 'help') {
    return (
      <div className="animate-fade-in" key="help">
        <HelpPage onBack={() => window.history.back()} />
      </div>
    )
  }

  if (page.name === 'create-repo') {
    return (
      <div className="animate-fade-in" key="create-repo">
        <CreateRepoPage
          initial={config}
          onBack={() => window.history.back()}
          onCreated={async newConfig => {
            setConfig(newConfig)
            await saveConfig(newConfig)
            navigate({ name: 'files' }, true) // 建站完成替换历史
          }}
        />
      </div>
    )
  }

  if (!config || page.name === 'settings') {
    return (
      <div className="animate-fade-in" key="settings">
        <SettingsPage
          initial={config}
          onSaved={async cfg => {
            setConfig(cfg)
            await saveConfig(cfg)
            navigate({ name: 'files' }, true)
          }}
          onLogout={() => {
            clearCredentials()
            setConfig(null)
            navigate({ name: 'settings' }, true)
          }}
          onCancel={config ? () => window.history.back() : undefined}
          onHelp={() => navigate({ name: 'help', from: 'settings' })}
          onOpenCreateRepo={() => navigate({ name: 'create-repo' })}
        />
      </div>
    )
  }

  return (
    <div className="animate-fade-in" key={page.name}>
      {page.name === 'editor' && (
        <EditorPage
          config={config}
          path={page.path}
          isNew={page.isNew}
          onBack={() => window.history.back()}
          onSaved={() => setRefreshKey(k => k + 1)}
        />
      )}
      {page.name === 'drafts' && (
        <DraftsPage
          onBack={() => window.history.back()}
          onRestore={(path, isNew) => openEditor(path, isNew, 'drafts')}
        />
      )}
      {page.name === 'images' && (
        <ImageListPage config={config} onBack={() => window.history.back()} />
      )}
      {page.name === 'audit' && (
        <AuditPage
          config={config}
          onBack={() => window.history.back()}
          onOpenPost={path => openEditor(path, false, 'files')}
        />
      )}
      {page.name === 'about' && (
        <AboutPage onBack={() => window.history.back()} />
      )}
      {page.name === 'files' && (
        <FileListPage
          key={refreshKey}
          config={config}
          onOpenSettings={() => navigate({ name: 'settings' })}
          onOpenDrafts={() => navigate({ name: 'drafts' })}
          onOpenImages={() => navigate({ name: 'images' })}
          onOpenAudit={() => navigate({ name: 'audit' })}
          onOpenHelp={() => navigate({ name: 'help', from: 'files' })}
          onOpenAbout={() => navigate({ name: 'about' })}
          onOpenFile={(path, isNew = false) => openEditor(path, isNew, 'files')}
        />
      )}
    </div>
  )
}