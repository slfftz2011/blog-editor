import type { RepoConfig, FileItem } from '../types'
import type { ThemeOption } from '../data/themes'
import { rawFileBase } from './imagePaths'
import { defaultConfig } from './storage'

const API = 'https://api.github.com'

/** 路径分段编码，兼容中文、#、? 等字符 */
function encodeRepoPath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

/** Git ref 路径编码，保留分支名中的层级斜杠 */
function encodeRef(branch: string): string {
  return branch.split('/').map(encodeURIComponent).join('/')
}

export function headers(token: string): Record<string, string> {
  const safeToken = token.replace(/[^\x20-\x7E]/g, '').trim()
  return {
    Authorization: `Bearer ${safeToken}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'BlogEditor-App',
  }
}

export const WORKFLOW_SETUP_YML = `name: Setup Blog Environment
on:
  workflow_dispatch:
    inputs:
      theme:
        required: true
        default: 'butterfly'
jobs:
  setup:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      
      - name: Init Core & Theme
        run: |
          npx hexo init temp-blog
          cp temp-blog/package.json .
          rm -rf temp-blog
          npm install hexo-renderer-pug hexo-renderer-stylus --save
          
          THEME="\${{ github.event.inputs.theme }}"
          
          # 👇 去掉 -b master，让 git 自动拉取各主题的默认分支
          if [ "\$THEME" = "butterfly" ]; then
            git clone https://github.com/jerryc127/hexo-theme-butterfly.git themes/butterfly
            rm -rf themes/butterfly/.git
          elif [ "\$THEME" = "fluid" ]; then
            git clone https://github.com/fluid-dev/hexo-theme-fluid.git themes/fluid
            rm -rf themes/fluid/.git
          elif [ "\$THEME" = "next" ]; then
            git clone https://github.com/next-theme/hexo-theme-next.git themes/next
            rm -rf themes/next/.git
          elif [ "\$THEME" = "volantis" ]; then
            git clone https://github.com/volantis-x/hexo-theme-volantis.git themes/volantis
            rm -rf themes/volantis/.git
          fi
          
          if [ "\$THEME" != "landscape" ]; then
            sed -i "s/^theme: .*/theme: \$THEME/" _config.yml
          fi

      - name: Commit and Push
        run: |
          rm -rf public .deploy_git
          git config user.name "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"
          
          git add package.json _config.yml .gitignore source themes
          git commit -m "chore: auto setup theme \${{ github.event.inputs.theme }}" || echo "No changes to commit"
          git push
`

export const WORKFLOW_DEPLOY_YML = `name: Deploy Blog
on:
  push:
    branches: [dev]
  workflow_dispatch:
  workflow_run:
    workflows: ["Setup Blog Environment"]
    types:
      - completed

concurrency:
  group: \${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: true

jobs:
  build-deploy:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      
      - name: Check package.json
        id: check_pkg
        run: |
          if [ -f "package.json" ]; then
            echo "exists=true" >> $GITHUB_OUTPUT
          else
            echo "exists=false" >> $GITHUB_OUTPUT
          fi

      - name: Install dependencies
        if: steps.check_pkg.outputs.exists == 'true'
        run: npm install

      - name: Build
        if: steps.check_pkg.outputs.exists == 'true'
        run: |
          npx hexo clean
          npx hexo generate

      - name: Deploy to main
        if: steps.check_pkg.outputs.exists == 'true'
        uses: peaceiris/actions-gh-pages@v4
        with:
          github_token: \${{ secrets.GITHUB_TOKEN }}
          publish_branch: main
          publish_dir: ./public
          force_orphan: true
`
// 注意：deploy.yml 的 force_orphan: true 仅重建 main（纯部署产物分支），
// 文章源码保存在 dev 分支，不会被覆盖。请勿在 main 上手动存放内容。
export const WORKFLOW_DEPLOY_YML_NOTE = 'main 为部署产物分支，由 Deploy Blog 工作流独占管理'

// 仅向现有仓库注入（覆盖）工作流
export async function injectWorkflowsToRepo(cfg: RepoConfig, repoName: string, branch: string) {
  const repoCfg = { ...cfg, repo: repoName, branch }
  await writeFile(repoCfg, '.github/workflows/setup.yml', WORKFLOW_SETUP_YML, 'ci: update setup workflow')
  await writeFile(repoCfg, '.github/workflows/deploy.yml', WORKFLOW_DEPLOY_YML, 'ci: update deploy workflow')
}

/**
 * P0-4: 覆盖前为指定分支创建只读备份分支（指向当前 commit），返回备份分支名。
 * 分支不存在时返回 null，调用方无需备份。
 */
export async function backupBranch(
  cfg: RepoConfig,
  repoName: string,
  branch: string,
): Promise<string | null> {
  const refRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/git/ref/heads/${branch}`, {
    headers: headers(cfg.token),
  })
  if (refRes.status === 404) return null
  await handle(refRes)
  const refData = await refRes.json()
  const sha: string | undefined = refData.object?.sha
  if (!sha) return null

  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)
  const rand = Math.random().toString(36).slice(2, 6)
  const backupName = `backup-${branch}-${stamp}-${rand}`
  const createRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/git/refs`, {
    method: 'POST',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: `refs/heads/${backupName}`, sha }),
  })
  await handle(createRes)
  return backupName
}

/**
 * P0-4: 覆盖前备份当前默认分支与目标分支，返回新建的备份分支名列表。
 */
export async function backupBeforeOverwrite(
  cfg: RepoConfig,
  repoName: string,
  targetBranch: string,
): Promise<string[]> {
  const repoRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}`, {
    headers: headers(cfg.token),
  })
  await handle(repoRes)
  const repoData = await repoRes.json()
  const branches = new Set<string>([repoData.default_branch || 'main', targetBranch])
  const names: string[] = []
  for (const b of branches) {
    const name = await backupBranch(cfg, repoName, b)
    if (name) names.push(name)
  }
  return names
}

/** P0-3: 409 SHA 冲突专用错误类型，供调用方区分冲突与普通错误 */
export class ConflictError extends Error {
  constructor(message?: string) {
    super(
      message ||
        '保存冲突：远端文件已被其他设备或网页修改（SHA 不匹配）。请选择「重新加载远端」或「强制覆盖」，以免丢失改动。',
    )
    this.name = 'ConflictError'
  }
}

export function isConflictError(e: unknown): e is ConflictError {
  return e instanceof ConflictError || (e instanceof Error && e.name === 'ConflictError')
}

async function handle(res: Response): Promise<Response> {
  if (res.ok) return res
  let msg = `HTTP ${res.status}`
  try {
    const data = await res.json()
    // 如果 GitHub 返回了具体的 message 和 documentation_url，直接显示
    if (data.message) msg = data.message
    if (data.errors) msg += ` (${JSON.stringify(data.errors)})`
  } catch {}

  // P0-3: 409 表示基于旧 SHA 写入被拒，交由调用方引导用户决策，不直接丢数据
  if (res.status === 409) throw new ConflictError()

  if (res.status === 401) msg = '认证失败：PAT 无效或已过期'
  else if (res.status === 403) {
    if (msg.includes('rate limit')) {
      msg = 'GitHub API 触发限流，请稍后再试'
    } else {
      msg = `权限不足: ${msg}。请检查 Token 是否有 Contents 和 Workflow 写入权限。`
    }
  }
  else if (res.status === 404) msg = '仓库或路径不存在'

  throw new Error(msg)
}

function b64Encode(str: string): string {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  bytes.forEach(b => (bin += String.fromCharCode(b)))
  return btoa(bin)
}

function b64Decode(b64: string): string {
  const bin = atob(b64.replace(/\n/g, ''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

export async function testConnection(cfg: RepoConfig): Promise<string> {
  const res = await fetch(`${API}/repos/${cfg.owner}/${cfg.repo}`, {
    headers: headers(cfg.token),
  })
  await handle(res)
  const data = await res.json()
  return `已连接 ${data.full_name}，默认分支 ${data.default_branch}`
}

export async function listMdFiles(cfg: RepoConfig): Promise<FileItem[]> {
  const url = `${API}/repos/${cfg.owner}/${cfg.repo}/git/trees/${cfg.branch}?recursive=1`
  const res = await fetch(url, { headers: headers(cfg.token) })
  await handle(res)
  const data = await res.json()
  const prefix = cfg.postsPath.replace(/\/+$/, '') + '/'
  return (data.tree as any[])
    .filter(e => e.type === 'blob')
    .filter(e => e.path.startsWith(prefix) && e.path.toLowerCase().endsWith('.md'))
    .map(e => ({ path: e.path, name: e.path.substring(prefix.length) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** 获取分支下全部 blob 路径（供资源体检做引用存在性比对） */
export async function listAllBlobPaths(cfg: RepoConfig): Promise<string[]> {
  const url = `${API}/repos/${cfg.owner}/${cfg.repo}/git/trees/${cfg.branch}?recursive=1`
  const res = await fetch(url, { headers: headers(cfg.token) })
  await handle(res)
  const data = await res.json()
  return (data.tree as any[])
    .filter(e => e.type === 'blob')
    .map(e => e.path as string)
}

export async function readFile(
  cfg: RepoConfig,
  path: string,
): Promise<{ content: string; sha: string }> {
  const url = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(path)}?ref=${cfg.branch}`
  const res = await fetch(url, { headers: headers(cfg.token) })
  await handle(res)
  const data = await res.json()
  return { content: b64Decode(data.content), sha: data.sha }
}

export async function writeFile(
  cfg: RepoConfig,
  path: string,
  content: string,
  message: string,
  sha?: string,
): Promise<void> {
  const url = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(path)}`
  const body: any = { message, content: b64Encode(content), branch: cfg.branch }
  if (sha) body.sha = sha
  const res = await fetch(url, {
    method: 'PUT',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  await handle(res)
}

/**
 * P0-3: 冲突后强制覆盖——重新读取远端最新 SHA 再提交本地内容。
 * 若远端文件已被删除（404），则以无 SHA 方式重新创建。
 */
export async function writeFileForce(
  cfg: RepoConfig,
  path: string,
  content: string,
  message: string,
): Promise<void> {
  const getUrl = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(path)}?ref=${cfg.branch}`
  const getRes = await fetch(getUrl, { headers: headers(cfg.token) })
  let sha: string | undefined
  if (getRes.ok) {
    const data = await getRes.json()
    sha = data.sha
  } else if (getRes.status !== 404) {
    await handle(getRes)
  }
  await writeFile(cfg, path, content, message, sha)
}

export async function uploadBinaryFile(
  cfg: RepoConfig,
  path: string,
  base64Content: string,
  message: string,
): Promise<void> {
  const url = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(path)}`
  const body = {
    message,
    content: base64Content,
    branch: cfg.branch,
  }
  const res = await fetch(url, {
    method: 'PUT',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  await handle(res)
}

export async function deleteFile(cfg: RepoConfig, path: string, message: string): Promise<void> {
  // 删除必须先查 SHA
  const getUrl = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(path)}?ref=${cfg.branch}`
  const getRes = await fetch(getUrl, { headers: headers(cfg.token) })
  await handle(getRes)
  const { sha } = await getRes.json()

  const delUrl = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(path)}`
  const delRes = await fetch(delUrl, {
    method: 'DELETE',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sha, branch: cfg.branch }),
  })
  await handle(delRes)
}

/**
 * P2-11: 原子重命名——通过 Git Data API 在单次提交中同时删除旧路径、复用原 blob 指向新路径。
 * 避免旧版「先建后删」中途失败留下重复文件；目标已存在或分支并发更新时直接中止，不产生半完成状态。
 */
export async function renameFile(
  cfg: RepoConfig,
  oldPath: string,
  newPath: string,
  message: string,
): Promise<void> {
  const base = `${API}/repos/${cfg.owner}/${cfg.repo}`
  const auth = headers(cfg.token)

  // 1. 获取分支当前指向的 commit 与其 tree
  const refRes = await fetch(`${base}/git/ref/heads/${encodeRef(cfg.branch)}`, { headers: auth })
  await handle(refRes)
  const parentSha: string | undefined = (await refRes.json()).object?.sha
  if (!parentSha) throw new Error('无法获取分支最新提交，请刷新后重试')

  const commitRes = await fetch(`${base}/git/commits/${parentSha}`, { headers: auth })
  await handle(commitRes)
  const baseTreeSha: string | undefined = (await commitRes.json()).tree?.sha
  if (!baseTreeSha) throw new Error('无法获取分支目录树，请刷新后重试')

  // 2. 读取旧文件 blob SHA，并确认新路径未被占用（不静默覆盖他人文件）
  const getRes = await fetch(`${base}/contents/${encodeRepoPath(oldPath)}?ref=${encodeURIComponent(cfg.branch)}`, { headers: auth })
  await handle(getRes)
  const blobSha: string | undefined = (await getRes.json()).sha
  if (!blobSha) throw new Error('无法读取原文件 SHA，请刷新后重试')

  const targetRes = await fetch(`${base}/contents/${encodeRepoPath(newPath)}?ref=${encodeURIComponent(cfg.branch)}`, { headers: auth })
  if (targetRes.ok) throw new Error(`目标文件已存在：${newPath}，请换一个文件名`)
  if (targetRes.status !== 404) await handle(targetRes)

  // 3. 单次 Tree + Commit：删除旧路径（sha:null）并复用原 blob 创建新路径
  const treeRes = await fetch(`${base}/git/trees`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: [
        { path: oldPath, mode: '100644', type: 'blob', sha: null },
        { path: newPath, mode: '100644', type: 'blob', sha: blobSha },
      ],
    }),
  })
  await handle(treeRes)
  const newTreeSha: string = (await treeRes.json()).sha

  const createCommitRes = await fetch(`${base}/git/commits`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, tree: newTreeSha, parents: [parentSha] }),
  })
  await handle(createCommitRes)
  const newCommitSha: string = (await createCommitRes.json()).sha

  // 4. 非 force 前移分支指针；期间若远端有新提交则返回 422，交由 ConflictError 引导刷新
  const patchRes = await fetch(`${base}/git/refs/heads/${encodeRef(cfg.branch)}`, {
    method: 'PATCH',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sha: newCommitSha, force: false }),
  })
  if (patchRes.status === 422) {
    throw new ConflictError('重命名冲突：远端分支在操作中已更新，请刷新列表后重试')
  }
  await handle(patchRes)
}

export interface ImageItem {
  path: string      // 完整路径，如 source/images/post1/xxx.jpg
  name: string      // 文件名，如 xxx.jpg
  folder: string    // 所在目录，如 post1（相对于 imageDir）
  url: string       // 预览地址
  sha?: string
}

export async function listImages(cfg: RepoConfig): Promise<ImageItem[]> {
  const url = `${API}/repos/${cfg.owner}/${cfg.repo}/git/trees/${cfg.branch}?recursive=1`
  const res = await fetch(url, { headers: headers(cfg.token) })
  await handle(res)
  const data = await res.json()

  const imageDir = cfg.imageDir.replace(/\/+$/, '') + '/'
  const imgExts = /\.(jpe?g|png|gif|webp|svg)$/i
  const rawBase = rawFileBase(cfg)

  return (data.tree as any[])
    .filter(e => e.type === 'blob')
    .filter(e => e.path.startsWith(imageDir) && e.path.match(imgExts))
    .map(e => {
      const relativePath = e.path.substring(imageDir.length) // 例如 post1/xxx.jpg
      const parts = relativePath.split('/')
      const name = parts.pop() || ''
      const folder = parts.join('/') || '根目录'
      
      return {
        path: e.path,
        name,
        folder,
        url: rawBase + e.path,
        sha: e.sha
      }
    })
    .sort((a, b) => a.path.localeCompare(b.path))
}

export async function fetchHexoConfig(cfg: RepoConfig): Promise<{ root: string, postsPath: string, imageDir: string }> {
  // P2-11: 默认值与 storage.defaultConfig 共用，避免「自动补全」和「初始默认」两套口径
  const defaults = {
    root: defaultConfig.root,
    postsPath: defaultConfig.postsPath,
    imageDir: defaultConfig.imageDir,
  }
  try {
    const url = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/_config.yml?ref=${cfg.branch}`
    const res = await fetch(url, { headers: headers(cfg.token) })
    if (!res.ok) return defaults
    const data = await res.json()
    const content = b64Decode(data.content)
    
    // 提取 root
    let root = '/'
    const rootMatch = content.match(/^root:\s*['"]?([^'"\r\n]+)['"]?/m)
    if (rootMatch && rootMatch[1]) {
      root = rootMatch[1].trim()
      if (!root.endsWith('/')) root += '/'
      if (!root.startsWith('/')) root = '/' + root
    }

    // 提取 source_dir
    let sourceDir = 'source'
    const sourceMatch = content.match(/^source_dir:\s*['"]?([^'"\r\n]+)['"]?/m)
    if (sourceMatch && sourceMatch[1]) {
      sourceDir = sourceMatch[1].trim()
    }

    return {
      root,
      postsPath: `${sourceDir}/_posts`,
      imageDir: `${sourceDir}/images`
    }
  } catch (e) {
    console.error('读取 _config.yml 失败', e)
    return defaults
  }
}

// 触发模板仓库里配置的 setup.yml 工作流
export async function triggerSetupWorkflow(
  cfg: RepoConfig,
  repoName: string,
  themeId: string,
): Promise<void> {
  // 1. 确保 Actions 被启用（新仓库默认可能禁用了）
  // P0-4: 校验响应；仅 403/404 降级（新仓库 Actions 默认启用，最小权限 PAT 可能无权改此设置）
  const permRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/actions/permissions`, {
    method: 'PUT',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true }),
  })
  if (!permRes.ok && permRes.status !== 403 && permRes.status !== 404) {
    await handle(permRes)
  }

  // 2. 等待 1.5 秒，让 GitHub 后端的索引同步（防止报 404 找不到 workflow）
  await new Promise((r) => setTimeout(r, 1500))

  // 3. 获取仓库默认分支
  const repoRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}`, { headers: headers(cfg.token) })
  await handle(repoRes)
  const repoData = await repoRes.json()
  const defaultBranch = repoData.default_branch || 'dev'

  // 4. 触发 setup.yml
  const url = `${API}/repos/${cfg.owner}/${repoName}/actions/workflows/setup.yml/dispatches`
  const res = await fetch(url, {
    method: 'POST',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ref: defaultBranch,
      inputs: { theme: themeId },
    }),
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.message || `触发工作流失败，请确保 PAT 拥有 workflow 权限。`)
  }
}

// 保留 setupRepoAfterCreate，但最好放在工作流跑完之后由用户或后台慢慢处理
export async function setupRepoAfterCreate(
  cfg: RepoConfig,
  repoName: string,
): Promise<void> {
  // 1. 设置 Actions 权限为 Read and write（P0-4: 校验响应，403/404 降级）
  const wfPermRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/actions/permissions/workflow`, {
    method: 'PUT',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ default_workflow_permissions: 'write' }),
  })
  if (!wfPermRes.ok && wfPermRes.status !== 403 && wfPermRes.status !== 404) {
    await handle(wfPermRes)
  }

  // 2. 配置 Pages（先查再建/改，P0-4: 逐请求校验）
  const pagesUrl = `${API}/repos/${cfg.owner}/${repoName}/pages`
  const checkRes = await fetch(pagesUrl, { headers: headers(cfg.token) })
  const bodyData = JSON.stringify({
    build_type: 'legacy',
    source: { branch: 'main', path: '/' },
  })

  if (checkRes.status === 404) {
    const createPageRes = await fetch(pagesUrl, {
      method: 'POST',
      headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
      body: bodyData,
    })
    await handle(createPageRes)
  } else if (checkRes.ok) {
    const updatePageRes = await fetch(pagesUrl, {
      method: 'PUT',
      headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
      body: bodyData,
    })
    await handle(updatePageRes)
  } else {
    await handle(checkRes)
  }
}

export async function populateHexoFiles(
  cfg: RepoConfig,
  repoName: string,
  targetBranch: string = 'dev',
  /** P0-4: 仅当显式确认覆盖现有分支时才允许 force 强推，防止误覆盖 */
  allowForceOverwrite: boolean = false,
): Promise<void> {
  // 1. 获取 main 分支的头部 commit
  let latestCommitSha = ''
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 2000))
    const refRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/git/ref/heads/main`, {
      headers: headers(cfg.token),
    })
    if (refRes.ok) {
      const refData = await refRes.json()
      latestCommitSha = refData.object.sha
      break
    }
  }
  if (!latestCommitSha) throw new Error('等待 main 分支超时')

  // 2. 准备基础文件
  const baseFiles: Record<string, string> = {
    '.gitignore': 'node_modules/\npublic/\ndb.json\n.deploy_git/\n*.log\n',
    '_config.yml': `title: My Blog
subtitle: ''
description: ''
author: ${cfg.owner}
language: zh-CN
timezone: ''

url: https://${cfg.owner}.github.io/${repoName}
root: /${repoName}/
permalink: :year/:month/:day/:title/
theme: landscape
`,
    'source/_posts/hello-world.md': `---
title: Hello World
date: ${new Date().toISOString()}
tags:
---
欢迎使用 BlogEditor 一键生成的 Hexo 博客！
`,
    '.github/workflows/setup.yml': WORKFLOW_SETUP_YML,
    '.github/workflows/deploy.yml': WORKFLOW_DEPLOY_YML,
  }

  // 3. 批量创建 Blobs 并组装 Tree
  const tree: any[] = []
  for (const [path, content] of Object.entries(baseFiles)) {
    const blobRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/git/blobs`, {
      method: 'POST',
      headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, encoding: 'utf-8' }),
    })
    await handle(blobRes)
    const blob = await blobRes.json()
    tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha })
  }

  // 4. 👇 核心修复：创建全新的 Tree，去掉 base_tree，彻底清空旧垃圾！
  const treeRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/git/trees`, {
    method: 'POST',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ tree }), // 注意：这里没有 base_tree
  })
  await handle(treeRes)
  const treeObj = await treeRes.json()

  // 5. 创建全新的 Commit
  const newCommitRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/git/commits`, {
    method: 'POST',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'init: Reset Hexo base structure',
      tree: treeObj.sha,
      parents: [latestCommitSha],
    }),
  })
  await handle(newCommitRes)
  const newCommitObj = await newCommitRes.json()

  // 6. 创建 targetBranch (dev)；若已存在，仅在显式允许时才 force 覆盖
  const refRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/git/refs`, {
    method: 'POST',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ref: `refs/heads/${targetBranch}`,
      sha: newCommitObj.sha,
    }),
  })

  if (refRes.status === 422) {
    if (!allowForceOverwrite) {
      throw new Error(
        `分支 ${targetBranch} 已存在，为避免误覆盖，已中止操作。请在「开发者选项」中确认覆盖并备份后再试。`,
      )
    }
    const forceRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}/git/refs/heads/${targetBranch}`, {
      method: 'PATCH',
      headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ sha: newCommitObj.sha, force: true }),
    })
    await handle(forceRes)
  } else {
    await handle(refRes)
  }

  // 7. 设置默认分支为 targetBranch（P0-4: 校验响应）
  const defaultBranchRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}`, {
    method: 'PATCH',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ default_branch: targetBranch }),
  })
  await handle(defaultBranchRes)

  await new Promise((r) => setTimeout(r, 2000))
}

// 新建仓库（仅负责建库，建完调 populate）
export async function initHexoRepo(cfg: RepoConfig, repoName: string): Promise<void> {
  const createRes = await fetch(`${API}/user/repos`, {
    method: 'POST',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: repoName,
      private: false,
      auto_init: true, 
    }),
  })
  await handle(createRes)

  await populateHexoFiles(cfg, repoName, 'dev')
}

export async function waitForRepoAndBranch(
  cfg: RepoConfig,
  repoName: string,
  branchName: string = 'main',
  maxRetries: number = 15 // 最多重试 15 次（每次 2 秒，共 30 秒）
): Promise<void> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      // 1. 探活：仓库是否能访问
      const repoRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}`, {
        headers: headers(cfg.token),
      })
      
      if (repoRes.ok) {
        // 2. 探活：指定的分支是否已生成
        const branchRes = await fetch(
          `${API}/repos/${cfg.owner}/${repoName}/git/ref/heads/${branchName}`,
          { headers: headers(cfg.token) }
        )
        
        if (branchRes.ok) {
          // 仓库和分支都完美就绪，返回！
          return
        }
      }
    } catch (e) {
      // 忽略网络抖动，继续重试
    }
    
    // 静默等待 2 秒再试
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }

  // 如果重试了 30 秒还是不行，抛出终极错误
  throw new Error(`等待仓库 ${repoName} 及分支 ${branchName} 就绪超时，请稍后在设置中重试。`)
}