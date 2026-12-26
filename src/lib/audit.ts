import type { RepoConfig } from '../types'
import type { ImageItem } from './github'
import { listMdFiles, listImages, readFile, listAllBlobPaths } from './github'

/** 文章中的一处图片引用 */
export interface ImageRef {
  url: string
  line: number
}

/** 失效引用：文章引用了但仓库中找不到对应图片 */
export interface BrokenRef {
  postPath: string
  postName: string
  rawUrl: string
  line: number
  guessPath: string
}

/** 体检结果 */
export interface AuditResult {
  postCount: number
  imageCount: number
  refCount: number           // 本地图片引用总数（不含外链）
  broken: BrokenRef[]
  orphanImages: ImageItem[]  // 仓库中存在但未被任何文章引用的图片
  referencedPaths: string[]  // 被引用的仓库图片路径
}

const IMG_EXT = /\.(jpe?g|png|gif|webp|svg|avif|bmp)$/i

/** 去掉首尾斜杠 */
function trimSlashes(s: string): string {
  return s.replace(/^\/+|\/+$/g, '')
}

/** 规范化路径：折叠 . 与 ..，去除多余斜杠 */
function normalizePath(p: string): string {
  const out: string[] = []
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue
    if (seg === '..') { out.pop(); continue }
    out.push(seg)
  }
  return out.join('/')
}

/** 判断是否为外链/内联图片（不纳入本地体检） */
function isExternalUrl(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')
}

/**
 * 解析 Markdown 中的图片引用，返回原始 url 与所在行号。
 * 支持 ![alt](url)、![alt](<url>)、![alt](url "title")、含空格路径。
 */
export function parseMarkdownImages(content: string): ImageRef[] {
  const refs: ImageRef[] = []
  const re = /!\[[^\]]*\]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g
  const lines = content.split(/\r?\n/)
  lines.forEach((lineText, idx) => {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(lineText)) !== null) {
      const url = (m[1] || m[2] || '').trim()
      if (url) refs.push({ url, line: idx + 1 })
    }
  })
  return refs
}

/**
 * 把文章里的图片 URL 归一化为仓库内的候选路径。
 * 返回 { candidates, guess }：candidates 按优先级排列，命中任一即算有效；
 * guess 为最可能的仓库路径，用于失效展示。
 */
export function resolveImageCandidates(
  rawUrl: string,
  config: RepoConfig,
  postPath: string,
): { candidates: string[]; guess: string } {
  let url = rawUrl.trim()
  // 去掉 query / hash
  url = url.split(/[?#]/)[0]
  try { url = decodeURIComponent(url) } catch { /* 保留原样 */ }
  url = url.replace(/^\.\//, '')

  const cleanRoot = trimSlashes(config.root || '')
  const cleanPrefix = trimSlashes(config.imageUrlPrefix || '')
  const imageDir = trimSlashes(config.imageDir || '')
  const postsDir = trimSlashes(config.postsPath || '')

  // 1. 剥离站点 root 前缀，例如 /my-blog/img/a.jpg -> img/a.jpg
  let rel = url.replace(/^\/+/, '')
  if (cleanRoot) {
    const rootPrefix = cleanRoot + '/'
    if (rel.startsWith(rootPrefix)) rel = rel.slice(rootPrefix.length)
  }

  // 2. 剥离图片 URL 前缀，例如 img/a.jpg -> a.jpg
  if (cleanPrefix) {
    const imgPrefix = cleanPrefix + '/'
    if (rel.startsWith(imgPrefix)) rel = rel.slice(imgPrefix.length)
  }
  rel = rel.replace(/^\/+/, '')

  const candidates: string[] = []
  const postDir = postPath.includes('/') ? postPath.slice(0, postPath.lastIndexOf('/')) : ''
  // 相对文章所在目录引用（如 ../images/a.jpg），优先级最高
  if (postDir && (rawUrl.startsWith('./') || rawUrl.startsWith('../'))) {
    candidates.push(normalizePath(`${postDir}/${rel}`))
  }
  // 标准：imageDir + 相对路径
  candidates.push(normalizePath(imageDir ? `${imageDir}/${rel}` : rel))
  // 若 URL 本身就是仓库路径（如 source/images/...）
  candidates.push(normalizePath(rel))
  if (postsDir) candidates.push(normalizePath(`${postsDir}/${rel}`))

  // 去重，保持优先级
  const unique = Array.from(new Set(candidates.filter(Boolean)))
  return { candidates: unique, guess: unique[0] || rel }
}

/**
 * 执行资源体检：扫描全部文章的图片引用，与仓库真实 blob 比对。
 * onProgress 用于汇报扫描进度 (已完成文章数, 总文章数)。
 */
export async function runResourceAudit(
  config: RepoConfig,
  onProgress?: (done: number, total: number) => void,
): Promise<AuditResult> {
  const [posts, images, allPaths] = await Promise.all([
    listMdFiles(config),
    listImages(config),
    listAllBlobPaths(config),
  ])
  const pathSet = new Set(allPaths)
  const referenced = new Set<string>()
  const broken: BrokenRef[] = []
  let refCount = 0

  // 受控并发读取文章，避免触发 GitHub 限流
  const CONCURRENCY = 4
  let cursor = 0
  let done = 0
  async function worker() {
    while (cursor < posts.length) {
      const post = posts[cursor++]
      let content = ''
      try {
        content = (await readFile(config, post.path)).content
      } catch (e) {
        console.warn(`读取文章失败，跳过: ${post.path}`, e)
      }
      for (const ref of parseMarkdownImages(content)) {
        if (isExternalUrl(ref.url)) continue
        refCount++
        const { candidates, guess } = resolveImageCandidates(ref.url, config, post.path)
        const hit = candidates.find(p => pathSet.has(p))
        if (hit) {
          referenced.add(hit)
        } else {
          broken.push({
            postPath: post.path,
            postName: post.name,
            rawUrl: ref.url,
            line: ref.line,
            guessPath: guess,
          })
        }
      }
      done++
      onProgress?.(done, posts.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, posts.length) }, () => worker()))

  const orphanImages = images.filter(img => !referenced.has(img.path) && IMG_EXT.test(img.name))

  return {
    postCount: posts.length,
    imageCount: images.length,
    refCount,
    broken,
    orphanImages,
    referencedPaths: Array.from(referenced),
  }
}

/**
 * 解析单篇文章实际引用的仓库图片路径（按完整相对路径精确匹配，避免同名误判）。
 * allPaths 为仓库全部 blob 路径集合，用于确认候选路径真实存在。
 */
export function resolvePostImagePaths(
  content: string,
  config: RepoConfig,
  postPath: string,
  allPaths: Set<string>,
): string[] {
  const paths: string[] = []
  for (const ref of parseMarkdownImages(content)) {
    if (isExternalUrl(ref.url)) continue
    const { candidates } = resolveImageCandidates(ref.url, config, postPath)
    const hit = candidates.find(p => allPaths.has(p))
    if (hit && !paths.includes(hit)) paths.push(hit)
  }
  return paths
}

/**
 * 检查给定图片是否被其他文章引用（受控并发读取，返回 imagePath -> 引用它的文章路径列表）。
 * 用于删除文章时识别共用图片，避免误删其他文章的配图。
 */
export async function findSharedPostImages(
  config: RepoConfig,
  excludePostPath: string,
  imagePaths: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<Map<string, string[]>> {
  const shared = new Map<string, Set<string>>()
  if (imagePaths.length === 0) return new Map()
  const targets = new Set(imagePaths)
  const posts = (await listMdFiles(config)).filter(p => p.path !== excludePostPath)

  const CONCURRENCY = 4
  let cursor = 0
  let done = 0
  async function worker() {
    while (cursor < posts.length) {
      const post = posts[cursor++]
      let content = ''
      try {
        content = (await readFile(config, post.path)).content
      } catch (e) {
        console.warn(`读取文章失败，跳过共用检测: ${post.path}`, e)
      }
      const hits = new Set<string>()
      for (const ref of parseMarkdownImages(content)) {
        if (isExternalUrl(ref.url)) continue
        const { candidates } = resolveImageCandidates(ref.url, config, post.path)
        const hit = candidates.find(p => targets.has(p))
        if (hit) hits.add(hit)
      }
      for (const p of hits) {
        if (!shared.has(p)) shared.set(p, new Set())
        shared.get(p)!.add(post.path)
      }
      done++
      onProgress?.(done, posts.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, posts.length) }, () => worker()))
  return new Map(Array.from(shared, ([k, v]) => [k, Array.from(v)]))
}
