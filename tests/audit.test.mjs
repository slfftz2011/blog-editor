import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMarkdownImages, resolvePostImagePaths, findSharedPostImages } from '../.test-dist/audit.js'

const cfg = {
  owner: 'o', repo: 'r', branch: 'main', token: 't',
  root: '/', postsPath: 'source/_posts',
  imageDir: 'source/images', imageUrlPrefix: '/img',
}

const allPaths = new Set([
  'source/images/a.jpg',
  'source/images/sub/b.png',
  'source/images/c.jpg',
  'source/images/%E4%B8%AD%E6%96%87.jpg',
  'source/images/中文.jpg',
  'source/images/other/same.jpg',
  'source/_posts/p1.md',
  'source/_posts/p2.md',
])

const md = [
  '![a](/img/a.jpg)',
  '![b](<img/sub/b.png> "title")',
  '![c](../images/c.jpg?v=1)',
  '![d](/img/%E4%B8%AD%E6%96%87.jpg)',
  '![ext](https://example.com/x.jpg)',
  '![inline](data:image/png;base64,AAAA)',
  '![same](/img/other/same.jpg)',
].join('\n')

test('Markdown 图片引用解析与行号', () => {
  const refs = parseMarkdownImages(md)
  assert.equal(refs.length, 7)
  assert.equal(refs[0].line, 1)
  assert.equal(refs[1].url, 'img/sub/b.png')
})

test('关联图片按完整相对路径精确解析（编码/query/相对路径/外链过滤）', () => {
  assert.deepEqual(
    resolvePostImagePaths(md, cfg, 'source/_posts/p1.md', allPaths),
    [
      'source/images/a.jpg',
      'source/images/sub/b.png',
      'source/images/c.jpg',
      'source/images/中文.jpg',
      'source/images/other/same.jpg',
    ],
  )
})

test('共用图片识别避免误删', async () => {
  const posts = {
    'source/_posts/p1.md': md,
    'source/_posts/p2.md': '![same](/img/other/same.jpg)\n![a](/img/a.jpg)',
  }
  globalThis.fetch = async url => {
    if (url.includes('/git/trees/')) {
      return { ok: true, json: async () => ({ tree: [...allPaths].map(p => ({ type: 'blob', path: p })) }) }
    }
    const p = decodeURIComponent(url.match(/contents\/(.+)\?ref=/)[1])
    return { ok: true, json: async () => ({ content: btoa(unescape(encodeURIComponent(posts[p] || ''))), sha: 'x' }) }
  }
  const shared = await findSharedPostImages(cfg, 'source/_posts/p1.md', [
    'source/images/a.jpg', 'source/images/other/same.jpg', 'source/images/c.jpg',
  ])
  assert.deepEqual(
    Object.fromEntries([...shared.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
    {
      'source/images/a.jpg': ['source/_posts/p2.md'],
      'source/images/other/same.jpg': ['source/_posts/p2.md'],
    },
  )
})
