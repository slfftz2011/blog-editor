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

/**
 * 按用户配置套用自定义图片代理。
 * 未配置或地址非 raw.githubusercontent.com 时原样返回（直连）。
 * 支持两种写法：完整前缀 https://proxy.example/https://raw.githubusercontent.com，
 * 或域名 https://proxy.example；也支持 {url} 占位符模板。
 */
export function proxyImageUrl(url: string, proxy?: string): string {
  const p = normalizeImageProxy(proxy)
  if (!p || !url.includes(RAW_BASE)) return url
  if (p.includes('{url}')) return p.replace('{url}', url)
  const target = p.endsWith(RAW_BASE) ? p : `${p}/${RAW_BASE}`
  return url.replace(RAW_BASE, target)
}

/** 由仓库路径生成最终图片直连/代理地址 */
export function resolveRawImageUrl(config: RepoConfig, repoPath: string): string {
  return proxyImageUrl(rawFileBase(config) + repoPath.replace(/^\/+/, ''), config.imageProxy)
}
