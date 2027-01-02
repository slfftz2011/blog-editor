import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { versionCode, isNewer } from '../scripts/version-code.mjs'
import { versionCode as webVersionCode, isNewer as webIsNewer } from '../.test-dist/version.js'

const TAGS = [
  'v0.3.0-snapshot-1', 'v0.3.0-alpha-1', 'v0.3.0-beta-1',
  'v0.3.0-rc-1', 'v0.3.0-rc-2', 'v0.3.0-pre-1', 'v0.3.0',
  'v0.3.1-beta-1', 'v0.3.1-beta-2', 'v0.3.1', 'v0.3.2',
  'v0.4.0-beta-1', 'v0.4.0-beta-2', 'v0.4.0-rc-1', 'v0.4.0',
]

test('前端与 Gradle 构建脚本共用同一 versionCode 真源', () => {
  for (const tag of TAGS) {
    assert.equal(webVersionCode(tag), versionCode(tag), tag)
  }
  assert.equal(webIsNewer('v0.3.1', 'v0.3.1-beta-2'), isNewer('v0.3.1', 'v0.3.1-beta-2'))
})

test('预发布阶梯严格递增且正式版高于全部预发布', () => {
  const codes = TAGS.map(versionCode)
  assert.equal(new Set(codes).size, codes.length)
  for (let i = 1; i < codes.length; i++) {
    assert.ok(codes[i] > codes[i - 1], `${TAGS[i - 1]} < ${TAGS[i]}`)
  }
  assert.ok(versionCode('v0.3.1') > 1_790_000_000, '高于早期时间戳版本码基线')
})

test('isNewer 不误判同版与旧版', () => {
  assert.equal(isNewer('v0.3.1', 'v0.3.1'), false)
  assert.equal(isNewer('v0.3.0', 'v0.3.1'), false)
  assert.equal(isNewer('v0.3.1-beta-2', 'v0.3.1-beta-1'), true)
  assert.equal(isNewer('v0.3.1', 'v0.3.1-beta-2'), true)
})

test('package.json 版本号与发布目标一致', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal(pkg.version, '0.4.0-beta-1')
  assert.ok(pkg.scripts.test)
})
