import type { RepoConfig, FileItem } from '../types'
import type { ThemeOption } from '../data/themes'

const API = 'https://api.github.com'

function headers(token: string): Record<string, string> {
  const safeToken = token.replace(/[^\x20-\x7E]/g, '').trim()
  return {
    Authorization: `Bearer ${safeToken}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'BlogEditor-App', // 👈 必须加这一行！
  }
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

export async function renameFile(
  cfg: RepoConfig,
  oldPath: string,
  newPath: string,
  message: string,
): Promise<void> {
  // 1. 获取旧文件内容和 SHA
  const oldUrl = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(oldPath)}?ref=${cfg.branch}`
  const getRes = await fetch(oldUrl, { headers: headers(cfg.token) })
  await handle(getRes)
  const oldData = await getRes.json()

  // 2. 在新路径创建文件
  const newUrl = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(newPath)}`
  const putRes = await fetch(newUrl, {
    method: 'PUT',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      content: oldData.content, // GitHub 返回的已经是 base64，直接用
      branch: cfg.branch,
    }),
  })
  await handle(putRes)

  // 3. 删除旧文件
  const delUrl = `${API}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURI(oldPath)}`
  const delRes = await fetch(delUrl, {
    method: 'DELETE',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sha: oldData.sha, branch: cfg.branch }),
  })
  await handle(delRes)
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
  const rawBase = `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch}/`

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
  const defaults = { root: '/', postsPath: 'source/_posts', imageDir: 'source/images' }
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
  await fetch(`${API}/repos/${cfg.owner}/${repoName}/actions/permissions`, {
    method: 'PUT',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true }),
  })

  // 2. 等待 1.5 秒，让 GitHub 后端的索引同步（防止报 404 找不到 workflow）
  await new Promise((r) => setTimeout(r, 1500))

  // 3. 获取仓库默认分支
  const repoRes = await fetch(`${API}/repos/${cfg.owner}/${repoName}`, { headers: headers(cfg.token) })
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
  // 1. 设置 Actions 权限为 Read and write
  await fetch(`${API}/repos/${cfg.owner}/${repoName}/actions/permissions/workflow`, {
    method: 'PUT',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ default_workflow_permissions: 'write' }),
  })

  // 2. 配置 Pages（先查再建/改）
  const pagesUrl = `${API}/repos/${cfg.owner}/${repoName}/pages`
  const checkRes = await fetch(pagesUrl, { headers: headers(cfg.token) })
  const bodyData = JSON.stringify({
    build_type: 'legacy',
    source: { branch: 'main', path: '/' },
  })

  if (checkRes.status === 404) {
    await fetch(pagesUrl, {
      method: 'POST',
      headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
      body: bodyData,
    })
  } else if (checkRes.ok) {
    await fetch(pagesUrl, {
      method: 'PUT',
      headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
      body: bodyData,
    })
  }
}

export async function initHexoRepo(cfg: RepoConfig, repoName: string): Promise<void> {
  // 1. 创建仓库，auto_init: true 保证生成初始 main 分支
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

  // 等待 2 秒让 GitHub 后台准备好 main 分支的初始 commit
  await new Promise((r) => setTimeout(r, 2000))

  // 2. 准备文件：拆分为普通文件和工作流文件
  const normalFiles: Record<string, string> = {
    '.gitignore': 'node_modules/\npublic/\ndb.json\n.deploy_git/\n',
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
  }

  const workflowFiles: Record<string, string> = {
    '.github/workflows/setup.yml': `name: Setup Blog Environment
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
      - name: Init Core
        run: |
          npx hexo init temp-blog
          cp temp-blog/package.json .
          rm -rf temp-blog
          npm install hexo-renderer-pug hexo-renderer-stylus --save
          
          THEME="\${{ github.event.inputs.theme }}"
          if [ "\$THEME" = "butterfly" ]; then
            git clone -b master https://github.com/jerryc127/hexo-theme-butterfly.git themes/butterfly
            sed -i 's/^theme: .*/theme: butterfly/' _config.yml
          elif [ "\$THEME" = "fluid" ]; then
            git clone -b master https://github.com/fluid-dev/hexo-theme-fluid.git themes/fluid
            sed -i 's/^theme: .*/theme: fluid/' _config.yml
          elif [ "\$THEME" = "next" ]; then
            git clone -b master https://github.com/next-theme/hexo-theme-next.git themes/next
            sed -i 's/^theme: .*/theme: next/' _config.yml
          fi
      - name: Commit and Push
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"
          git add .
          git commit -m "chore: auto setup theme"
          git push
`,
    '.github/workflows/deploy.yml': `name: Deploy Blog
on:
  push:
    branches: [dev]
  workflow_dispatch:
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
      - run: npm install
      - run: npx hexo clean && npx hexo generate
      - uses: peaceiris/actions-gh-pages@v4
        with:
          github_token: \${{ secrets.GITHUB_TOKEN }}
          publish_branch: main
          publish_dir: ./public
`
  }

  // 3. 使用最稳定的 Contents API 逐个上传文件到 dev 分支
  // （如果 dev 不存在，GitHub 会自动基于 main 创建 dev）
  const repoCfg = { ...cfg, repo: repoName, branch: 'dev' }
  
  // 先传普通文件，此时还没有任何工作流，不会触发构建
  for (const [path, content] of Object.entries(normalFiles)) {
    await writeFile(repoCfg, path, content, `init: add ${path}`)
  }

  // 4. 将默认分支设为 dev (提前设置，确保后续触发使用正确分支)
  await fetch(`${API}/repos/${cfg.owner}/${repoName}`, {
    method: 'PATCH',
    headers: { ...headers(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ default_branch: 'dev' }),
  })

  // 5. 最后再传工作流文件，防止写入其他文件时触发
  for (const [path, content] of Object.entries(workflowFiles)) {
    await writeFile(repoCfg, path, content, `init: add ${path}`)
  }

  // 留出 2 秒给 GitHub 建立后台索引，确保后续触发工作流能找到文件
  await new Promise((r) => setTimeout(r, 2000))
}