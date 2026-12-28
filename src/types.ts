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
}

export interface FileItem {
  path: string
  name: string
}