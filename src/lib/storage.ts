import type { RepoConfig } from '../types'
import { loadToken, storeToken, clearStoredToken, hasStoredToken } from './secureToken'

const KEY = 'blog-editor-config'

export const defaultConfig: RepoConfig = {
  owner: '',
  repo: '',
  branch: 'dev',
  token: '',
  postsPath: 'source/_posts',
  imageDir: 'source/img',
  imageUrlPrefix: '/img',
  pagesBaseUrl: '',
  root: '/',
  imageProxy: '',
  imageProxyFallback: true,
}

/**
 * 异步加载配置。
 * token 不再与主配置一起明文存储，而是从加密存储中读取。
 * 兼容旧版本：若主配置里残留明文 token，会自动迁移为加密存储并清除明文。
 */
export async function loadConfig(): Promise<RepoConfig> {
  let base: Partial<RepoConfig> = {}
  let legacyPlainToken = ''
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      // 旧版本：token 明文存在主配置里，取出待迁移
      if (typeof parsed.token === 'string' && parsed.token) {
        legacyPlainToken = parsed.token
      }
      const { token: _ignored, ...rest } = parsed
      base = rest
    }
  } catch {
    base = {}
  }

  let token = await loadToken()

  // 迁移旧明文 token：加密存储后，从主配置中抹掉明文
  if (!token && legacyPlainToken) {
    await storeToken(legacyPlainToken)
    token = legacyPlainToken
    persistBase(base)
  }

  return { ...defaultConfig, ...base, token }
}

/** 保存配置：token 加密单独存储，主配置不含明文 */
export async function saveConfig(cfg: RepoConfig): Promise<void> {
  const { token, ...base } = cfg
  persistBase(base)
  await storeToken(token)
}

/** 只把非敏感字段写入主配置（内部函数） */
function persistBase(base: Partial<RepoConfig>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(base))
  } catch {
    // localStorage 不可用（隐私模式/配额满）时静默失败，不影响内存态使用
  }
}

/** 清除全部本地凭据与配置（退出登录） */
export function clearCredentials(): void {
  clearStoredToken()
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 忽略 */
  }
}

/** 是否已有登录凭据 */
export function hasCredentials(): boolean {
  return hasStoredToken()
}
