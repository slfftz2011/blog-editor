export interface RepoConfig {
  owner: string
  repo: string
  branch: string
  token: string
  postsPath: string
  imageDir: string
  imageUrlPrefix: string
  pagesBaseUrl: string
  root: string
  /** 可选自定义图片代理；留空则直连 raw.githubusercontent.com，不经过第三方 */
  imageProxy?: string
  /** 直连 raw 失败时是否自动尝试内置兜底代理（默认 true，可在设置中关闭以完全不走第三方） */
  imageProxyFallback?: boolean
}

export interface FileItem {
  path: string
  name: string
}