import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildImageFallbackChain,
  proxyImageUrl,
  normalizeImageProxy,
  rawFileBase,
  imageUrlMatchPrefix,
  buildImageMarkdownUrl,
  FALLBACK_IMAGE_PROXIES,
  isRawImageUrl,
} from '../.test-dist/imagePaths.js'

const cfg = {
  owner: 'slfftz2011', repo: 'blog', branch: 'dev', token: 't',
  root: '/blog', postsPath: 'source/_posts',
  imageDir: 'source/img', imageUrlPrefix: '/img',
}
const raw = rawFileBase(cfg) + 'source/img/2025/12/26/a.png'

test('站点图片 URL 拼接与前缀', () => {
  assert.equal(imageUrlMatchPrefix(cfg), '/blog/img/')
  assert.equal(buildImageMarkdownUrl(cfg, '2025/a.png'), '/blog/img/2025/a.png')
  assert.equal(rawFileBase(cfg), 'https://raw.githubusercontent.com/slfftz2011/blog/dev/')
})

test('内置兜底链仅包含实测可用的代理节点', () => {
  assert.deepEqual(FALLBACK_IMAGE_PROXIES, [
    'https://gh-proxy.org',
    'https://gh-proxy.com',
    'https://cdn.jsdelivr.net/gh/{owner}/{repo}@{branch}/{path}',
  ])
  assert.deepEqual(buildImageFallbackChain(raw, cfg), [
    raw,
    'https://gh-proxy.org/' + raw,
    'https://gh-proxy.com/' + raw,
    'https://cdn.jsdelivr.net/gh/slfftz2011/blog@dev/source/img/2025/12/26/a.png',
  ])
})

test('兜底开关与自定义代理', () => {
  assert.deepEqual(buildImageFallbackChain(raw, { ...cfg, imageProxyFallback: false }), [raw])
  assert.deepEqual(
    buildImageFallbackChain(raw, { ...cfg, imageProxyFallback: false, imageProxy: 'https://my.proxy' }),
    [raw, 'https://my.proxy/' + raw],
  )
  assert.equal(buildImageFallbackChain(raw, { ...cfg, imageProxy: FALLBACK_IMAGE_PROXIES[0] }).length, 4)
})

test('三种代理写法与无效值回退', () => {
  assert.equal(normalizeImageProxy('javascript:alert(1)'), '')
  assert.equal(proxyImageUrl(raw, 'https://p.example'), 'https://p.example/' + raw)
  assert.equal(proxyImageUrl(raw, 'https://p.example/?u={url}'), 'https://p.example/?u=' + raw)
  assert.equal(
    proxyImageUrl(raw, 'https://cdn.jsdelivr.net/gh/{owner}/{repo}@{branch}/{path}'),
    'https://cdn.jsdelivr.net/gh/slfftz2011/blog@dev/source/img/2025/12/26/a.png',
  )
})

test('外链与 data URI 不套用代理', () => {
  assert.deepEqual(buildImageFallbackChain('https://cdn.example.com/a.png', cfg), ['https://cdn.example.com/a.png'])
  assert.deepEqual(buildImageFallbackChain('data:image/png;base64,AAAA', cfg), ['data:image/png;base64,AAAA'])
  assert.equal(isRawImageUrl(raw), true)
  assert.equal(isRawImageUrl('https://raw.githubusercontent.com.evil.com/a'), false)
})
