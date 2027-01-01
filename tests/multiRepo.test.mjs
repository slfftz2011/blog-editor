import test from 'node:test'
import assert from 'node:assert/strict'
import { loadRepos, saveRepo, switchRepo, removeRepo, clearCredentials, repoId, defaultConfig } from '../.test-dist/storage.js'
import { saveDraft, loadDraft, clearDraft, listDrafts } from '../.test-dist/draft.js'
import { loadToken } from '../.test-dist/secureToken.js'

function mockLocalStorage() {
  const map = new Map()
  return {
    get length() { return map.size },
    key: i => Array.from(map.keys())[i] ?? null,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    clear: () => map.clear(),
  }
}

test.beforeEach(() => {
  globalThis.localStorage = mockLocalStorage()
})

test('旧版单配置、明文 token 与草稿自动迁移到多仓库槽位', async () => {
  localStorage.setItem('blog-editor-config', JSON.stringify({
    owner: 'Old', repo: 'Blog', branch: 'dev', token: 'ghp_oldtoken', imageDir: 'source/img',
  }))
  localStorage.setItem('draft:source/_posts/a.md', JSON.stringify({
    content: 'legacy content', savedAt: Date.now(), isNew: false,
  }))

  const store = await loadRepos()
  assert.equal(store.repos.length, 1)
  assert.equal(store.activeId, 'old/blog')
  assert.equal(store.repos[0].token, 'ghp_oldtoken')
  assert.equal(localStorage.getItem('blog-editor-config'), null)
  assert.equal(localStorage.getItem('blog-editor-secure-token'), null)
  assert.ok(localStorage.getItem('blog-editor-secure-token::old/blog'))
  assert.equal(localStorage.getItem('draft:source/_posts/a.md'), null)
  assert.equal(listDrafts('old/blog').length, 1)
  assert.equal(listDrafts('old/blog')[0].content, 'legacy content')
})

test('多仓库凭据独立、切换与移除互不影响，PAT 留空沿用旧值', async () => {
  await saveRepo({ ...defaultConfig, owner: 'A', repo: 'One', token: 'tk_a' })
  await saveRepo({ ...defaultConfig, owner: 'B', repo: 'Two', token: 'tk_b' })
  let store = await loadRepos()
  assert.equal(store.repos.length, 2)
  assert.equal(store.activeId, 'b/two')
  assert.equal(await loadToken('a/one'), 'tk_a')
  assert.equal(await loadToken('b/two'), 'tk_b')

  const a = await switchRepo('a/one')
  assert.equal(a.token, 'tk_a')
  const updated = await saveRepo({ ...a, token: '', postsPath: 'content/post' })
  assert.equal(updated.repos.find(r => repoId(r) === 'a/one').postsPath, 'content/post')
  assert.equal(updated.repos.find(r => repoId(r) === 'a/one').token, 'tk_a')

  store = await removeRepo('a/one')
  assert.equal(store.repos.length, 1)
  assert.equal(await loadToken('a/one'), '')
  assert.equal((await loadRepos()).repos[0].token, 'tk_b')
  assert.equal((await loadRepos()).activeId, 'b/two')

  const empty = await clearCredentials('b/two')
  assert.equal(empty.repos.length, 0)
  assert.equal(empty.activeId, '')
})

test('草稿按仓库维度隔离，不串扰', () => {
  saveDraft('source/_posts/x.md', 'A content', false, 'a/one')
  saveDraft('source/_posts/x.md', 'B content', false, 'b/two')
  assert.equal(loadDraft('source/_posts/x.md', 'a/one').content, 'A content')
  assert.equal(loadDraft('source/_posts/x.md', 'b/two').content, 'B content')
  assert.equal(listDrafts('a/one').length, 1)
  assert.equal(listDrafts('b/two').length, 1)

  clearDraft('source/_posts/x.md', 'a/one')
  assert.equal(listDrafts('a/one').length, 0)
  assert.equal(listDrafts('b/two').length, 1)
})
