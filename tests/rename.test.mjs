import test from 'node:test'
import assert from 'node:assert/strict'
import { renameFile, ConflictError, fetchHexoConfig } from '../.test-dist/github.js'
import { defaultConfig } from '../.test-dist/storage.js'

const cfg = { ...defaultConfig, owner: 'o', repo: 'r', branch: 'dev', token: 't' }

function json(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function mockFetch(overrides = {}) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    const entry = { url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined }
    calls.push(entry)
    if (overrides.onCall) {
      const custom = overrides.onCall(entry)
      if (custom) return custom
    }
    if (entry.url.includes('/git/ref/heads/')) return json({ object: { sha: 'commit-1' } })
    if (entry.url.includes('/git/commits/commit-1')) return json({ tree: { sha: 'tree-1' } })
    if (entry.url.includes('/contents/source/_posts/old.md')) return json({ sha: 'blob-sha' })
    if (entry.url.includes('/contents/source/_posts/new.md')) return json({ message: 'Not Found' }, 404)
    if (entry.url.endsWith('/git/trees')) return json({ sha: 'tree-2' })
    if (entry.url.endsWith('/git/commits')) return json({ sha: 'commit-2' })
    if (entry.url.includes('/git/refs/heads/')) return json({ ref: 'refs/heads/dev' })
    throw new Error(`未预期的请求: ${entry.url}`)
  }
  return {
    calls,
    restore: () => { globalThis.fetch = original },
  }
}

test('P2-11: 重命名在单次提交中原子完成，不先建后删', async () => {
  const m = mockFetch()
  try {
    await renameFile(cfg, 'source/_posts/old.md', 'source/_posts/new.md', 'rename post')
    const treeCall = m.calls.find(c => c.url.endsWith('/git/trees') && c.method === 'POST')
    assert.ok(treeCall, '应创建单次 tree')
    assert.equal(treeCall.body.base_tree, 'tree-1')
    assert.deepEqual(treeCall.body.tree, [
      { path: 'source/_posts/old.md', mode: '100644', type: 'blob', sha: null },
      { path: 'source/_posts/new.md', mode: '100644', type: 'blob', sha: 'blob-sha' },
    ])

    const commitCall = m.calls.find(c => c.url.endsWith('/git/commits') && c.method === 'POST')
    assert.deepEqual(commitCall.body.parents, ['commit-1'])
    assert.equal(commitCall.body.tree, 'tree-2')

    const patchCall = m.calls.find(c => c.method === 'PATCH')
    assert.equal(patchCall.body.sha, 'commit-2')
    assert.equal(patchCall.body.force, false)

    // 不应出现 contents API 的 PUT / DELETE（旧版非原子做法）
    assert.equal(m.calls.filter(c => c.method === 'PUT' || c.method === 'DELETE').length, 0)
  } finally {
    m.restore()
  }
})

test('目标文件已存在时中止，不创建任何提交', async () => {
  const m = mockFetch({
    onCall: e => e.url.includes('/contents/source/_posts/new.md') ? json({ sha: 'other' }, 200) : null,
  })
  try {
    await assert.rejects(
      renameFile(cfg, 'source/_posts/old.md', 'source/_posts/new.md', 'rename post'),
      /目标文件已存在/,
    )
    assert.equal(m.calls.filter(c => c.method === 'POST' || c.method === 'PATCH').length, 0)
  } finally {
    m.restore()
  }
})

test('分支并发更新（422）转换为 ConflictError', async () => {
  const m = mockFetch({
    onCall: e => e.method === 'PATCH' ? json({ message: 'Update is not a fast forward' }, 422) : null,
  })
  try {
    await assert.rejects(
      renameFile(cfg, 'source/_posts/old.md', 'source/_posts/new.md', 'rename post'),
      err => err instanceof ConflictError,
    )
  } finally {
    m.restore()
  }
})

test('P2-11: 默认图片目录与 fetchHexoConfig 默认值一致', async () => {
  const m = mockFetch({ onCall: e => e.url.includes('/contents/_config.yml') ? json({ message: 'Not Found' }, 404) : null })
  try {
    const defaults = await fetchHexoConfig(cfg)
    assert.deepEqual(defaults, {
      root: defaultConfig.root,
      postsPath: defaultConfig.postsPath,
      imageDir: defaultConfig.imageDir,
    })
    assert.equal(defaultConfig.imageDir, 'source/images')
  } finally {
    m.restore()
  }
})
