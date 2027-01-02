import type { RepoConfig } from '../types'
import { loadToken, storeToken, removeStoredToken, clearStoredToken, hasStoredToken } from './secureToken'
import { migrateLegacyDrafts } from './draft'

const REPOS_KEY = 'blog-editor-repos'
const ACTIVE_KEY = 'blog-editor-active-repo'
const LEGACY_KEY = 'blog-editor-config'

export interface RepoStore {
  repos: RepoConfig[]
  activeId: string
}

export const defaultConfig: RepoConfig = {
  owner: '',
  repo: '',
  branch: 'dev',
  token: '',
  postsPath: 'source/_posts',
  imageDir: 'source/images',
  imageUrlPrefix: '/img',
  pagesBaseUrl: '',
  root: '/',
  imageProxy: '',
  imageProxyFallback: true,
}

/** 仓库唯一标识（大小写不敏感，与 GitHub 仓库命名一致），同时用作草稿命名空间 */
export function repoId(cfg: Pick<RepoConfig, 'owner' | 'repo'>): string {
  return `${(cfg.owner || '').trim()}/${(cfg.repo || '').trim()}`.toLowerCase()
}

function persist(store: RepoStore): void {
  try {
    const safeRepos = store.repos.map(({ token: _t, ...rest }) => rest)
    localStorage.setItem(REPOS_KEY, JSON.stringify(safeRepos))
    if (store.activeId) localStorage.setItem(ACTIVE_KEY, store.activeId)
    else localStorage.removeItem(ACTIVE_KEY)
  } catch {
    // localStorage 不可用（隐私模式/配额满）时静默失败，不影响内存态使用
  }
}

async function hydrate(repo: RepoConfig): Promise<RepoConfig> {
  return { ...repo, token: await loadToken(repoId(repo)) }
}

/** 一次性迁移旧版单仓库配置 / 明文 token / 旧草稿到多仓库槽位 */
async function migrateLegacy(): Promise<RepoStore | null> {
  const raw = localStorage.getItem(LEGACY_KEY)
  if (!raw) return null
  let parsed: Record<string, any> = {}
  try {
    parsed = JSON.parse(raw)
  } catch {
    localStorage.removeItem(LEGACY_KEY)
    return null
  }
  const { token: legacyPlainToken, ...rest } = parsed
  const cfg: RepoConfig = { ...defaultConfig, ...rest, token: '' }
  const id = repoId(cfg)
  const legacyCipherToken = await loadToken()
  const token = String(legacyPlainToken || legacyCipherToken || '')
  if (token) await storeToken(token, id)
  migrateLegacyDrafts(id)

  localStorage.removeItem(LEGACY_KEY)
  localStorage.removeItem('blog-editor-secure-token')

  const store: RepoStore = { repos: [cfg], activeId: id }
  persist(store)
  return store
}

/** 读取全部已保存仓库与当前激活仓库（含解密后的 token） */
export async function loadRepos(): Promise<RepoStore> {
  let slots: RepoConfig[] = []
  try {
    const raw = localStorage.getItem(REPOS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) slots = parsed.map(p => ({ ...defaultConfig, ...p, token: '' }))
    }
  } catch {
    slots = []
  }

  if (slots.length === 0) {
    const migrated = await migrateLegacy()
    if (migrated) return { repos: await Promise.all(migrated.repos.map(hydrate)), activeId: migrated.activeId }
    return { repos: [], activeId: '' }
  }

  const savedActive = localStorage.getItem(ACTIVE_KEY) || ''
  const activeId = slots.some(s => repoId(s) === savedActive) ? savedActive : repoId(slots[0])
  return { repos: await Promise.all(slots.map(hydrate)), activeId }
}

/** 保存（新增或更新）一个仓库并设为当前激活；token 加密独立存储 */
export async function saveRepo(cfg: RepoConfig): Promise<RepoStore> {
  const id = repoId(cfg)
  if (!cfg.owner?.trim() || !cfg.repo?.trim()) throw new Error('仓库所有者与名称不能为空')

  const store = await loadRepos()
  const existing = store.repos.find(r => repoId(r) === id)
  const token = cfg.token?.trim() || existing?.token || await loadToken(id)
  const base: RepoConfig = { ...defaultConfig, ...cfg, token: '' }
  const nextRepos = existing
    ? store.repos.map(r => (repoId(r) === id ? base : r))
    : [...store.repos, base]
  const next: RepoStore = { repos: nextRepos, activeId: id }
  await storeToken(token, id)
  persist(next)
  return { repos: await Promise.all(next.repos.map(hydrate)), activeId: id }
}

/** 切换到指定仓库；返回解密后的配置 */
export async function switchRepo(id: string): Promise<RepoConfig | null> {
  const store = await loadRepos()
  const target = store.repos.find(r => repoId(r) === id)
  if (!target) return null
  const next = { ...store, activeId: id }
  persist(next)
  return target
}

/** 删除指定仓库及其凭据（草稿保留，避免误删写作内容） */
export async function removeRepo(id: string): Promise<RepoStore> {
  const store = await loadRepos()
  const nextRepos = store.repos.filter(r => repoId(r) !== id)
  const activeId = store.activeId === id ? (nextRepos[0] ? repoId(nextRepos[0]) : '') : store.activeId
  removeStoredToken(id)
  const next: RepoStore = { repos: nextRepos, activeId }
  persist(next)
  return { repos: await Promise.all(next.repos.map(hydrate)), activeId }
}

/** 退出登录：清除单个仓库或全部仓库的配置与加密凭据 */
export async function clearCredentials(id?: string): Promise<RepoStore> {
  if (id) return removeRepo(id)
  clearStoredToken()
  try {
    localStorage.removeItem(REPOS_KEY)
    localStorage.removeItem(ACTIVE_KEY)
    localStorage.removeItem(LEGACY_KEY)
  } catch {
    /* 忽略 */
  }
  return { repos: [], activeId: '' }
}

/** 是否已有登录凭据（不限定仓库时检查任意槽位） */
export function hasCredentials(id?: string): boolean {
  return hasStoredToken(id)
}

/** 兼容旧调用：读取当前激活仓库 */
export async function loadConfig(): Promise<RepoConfig> {
  const store = await loadRepos()
  const active = store.repos.find(r => repoId(r) === store.activeId) ?? store.repos[0]
  return active ?? { ...defaultConfig, token: '' }
}

/** 兼容旧调用：保存当前仓库 */
export async function saveConfig(cfg: RepoConfig): Promise<void> {
  await saveRepo(cfg)
}
