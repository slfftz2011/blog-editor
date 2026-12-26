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

/** raw.githubusercontent.com 基础地址 */
export function rawFileBase(config: RepoConfig): string {
  return `https://raw.githubusercontent.com/${config.owner}/${config.repo}/${config.branch}/`
}

/** 将 raw.githubusercontent.com 地址转换为 ghproxy 代理地址（其他域名原样返回） */
export function proxyImageUrl(url: string): string {
  const raw = 'https://raw.githubusercontent.com'
  return url.includes(raw) ? url.replace(raw, `https://ghproxy.net/${raw}`) : url
}
