import type { RepoConfig } from '../types'

/** 去除路径首尾斜杠，便于统一拼接 */
export function trimSlashes(s: string): string {
  return s.replace(/^\/+|\/+$/g, '')
}

/** 站点内图片 URL 前缀，例如 /blog/img/ 或 /img/ */
export function imageUrlMatchPrefix(config: RepoConfig): string {
  const root = trimSlashes(config.root || '')
  const prefix = trimSlashes(config.imageUrlPrefix || '')
  return `/${[root, prefix].filter(Boolean).join('/')}/`
}

/** 由「相对图片目录的路径」生成文章里的 Markdown 图片 URL */
export function buildImageMarkdownUrl(config: RepoConfig, relPath: string): string {
  const root = trimSlashes(config.root || '')
  const prefix = trimSlashes(config.imageUrlPrefix || '')
  return `/${[root, prefix, trimSlashes(relPath)].filter(Boolean).join('/')}`
}

/** 由仓库内图片完整路径生成文章里的 Markdown 图片 URL */
export function imageRepoPathToUrl(config: RepoConfig, repoPath: string): string {
  const imageDir = trimSlashes(config.imageDir || '')
  const rel = imageDir && repoPath.startsWith(`${imageDir}/`)
    ? repoPath.slice(imageDir.length + 1)
    : repoPath
  return buildImageMarkdownUrl(config, rel)
}

export const RAW_BASE = 'https://raw.githubusercontent.com'

/** raw.githubusercontent.com 基础地址（默认直连，无任何第三方中转） */
export function rawFileBase(config: RepoConfig): string {
  return `${RAW_BASE}/${config.owner}/${config.repo}/${config.branch}/`
}

/** 规范化用户自定义代理前缀；无效则视为未配置（直连） */
export function normalizeImageProxy(proxy?: string): string {
  const p = (proxy || '').trim().replace(/\/+$/, '')
  return /^https?:\/\//i.test(p) ? p : ''
}

/** 解析 raw 地址中的 owner/repo/branch/path，供模板型代理使用 */
export function parseRawImageUrl(url: string): { owner: string; repo: string; branch: string; path: string } | null {
  const m = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/)
  return m ? { owner: m[1], repo: m[2], branch: m[3], path: m[4] } : null
}

/**
 * 按用户配置套用自定义图片代理。
 * 未配置或地址非 raw.githubusercontent.com 时原样返回（直连）。
 * 支持三种写法：域名/完整前缀、{url} 完整地址模板、
 * 以及 {owner}/{repo}@{branch}/{path} 路径模板（如 jsDelivr）。
 */
export function proxyImageUrl(url: string, proxy?: string): string {
  const p = normalizeImageProxy(proxy)
  if (!p || !url.includes(RAW_BASE)) return url
  if (p.includes('{url}')) return p.replace('{url}', url)
  const parts = parseRawImageUrl(url)
  if (parts && p.includes('{owner}')) {
    return p
      .replace('{owner}', parts.owner)
      .replace('{repo}', parts.repo)
      .replace('{branch}', parts.branch)
      .replace('{path}', parts.path)
  }
  const target = p.endsWith(RAW_BASE) ? p : `${p}/${RAW_BASE}`
  return url.replace(RAW_BASE, target)
}

/** 由仓库路径生成最终图片直连/代理地址 */
export function resolveRawImageUrl(config: RepoConfig, repoPath: string): string {
  return proxyImageUrl(rawFileBase(config) + repoPath.replace(/^\/+/, ''), config.imageProxy)
}

/**
 * 内置兜底代理（仅在直连 raw 失败后按需尝试，可在设置中关闭）。
 * 均经真实博客图片实测：完整返回图片、无截断、无超时。
 */
export const FALLBACK_IMAGE_PROXIES: readonly string[] = [
  'https://gh-proxy.org',
  'https://gh-proxy.com',
  'https://cdn.jsdelivr.net/gh/{owner}/{repo}@{branch}/{path}',
]

/** 判断地址是否为 GitHub raw 图片链（外链 / data URI 不做代理） */
export function isRawImageUrl(url: string): boolean {
  return url.startsWith(`${RAW_BASE}/`)
}

/**
 * 生成图片加载候选链：直连 raw → 自定义代理（若有）→ 内置兜底代理（若启用）。
 * 仅在需要加载图片时按序尝试，绝不改写文章中的 Markdown 链接。
 */
export function buildImageFallbackChain(
  url: string,
  config?: Pick<RepoConfig, 'imageProxy' | 'imageProxyFallback'>,
): string[] {
  if (!isRawImageUrl(url)) return [url]
  const chain: string[] = [url]
  const custom = normalizeImageProxy(config?.imageProxy)
  if (custom) chain.push(proxyImageUrl(url, custom))
  if (config?.imageProxyFallback !== false) {
    for (const proxy of FALLBACK_IMAGE_PROXIES) chain.push(proxyImageUrl(url, proxy))
  }
  return Array.from(new Set(chain))
}

/** 用 img 元素实测某个候选图片地址在当前网络下能否真正加载成功 */
export function probeImageUrl(url: string, timeoutMs = 6000): Promise<boolean> {
  return new Promise(resolve => {
    const img = new Image()
    let settled = false
    const done = (ok: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      img.onload = img.onerror = null
      img.src = ''
      resolve(ok)
    }
    const timer = setTimeout(() => done(false), timeoutMs)
    img.onload = () => done(img.naturalWidth > 0)
    img.onerror = () => done(false)
    img.src = url
  })
}
