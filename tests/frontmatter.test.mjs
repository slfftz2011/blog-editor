import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFrontmatter, stringifyFrontmatter, fieldValue, arrayValue } from '../.test-dist/frontmatter.js'

test('解析嵌套、多行、转义与未知字段并原样保留', () => {
  const md = `---
title: "Hexo: 冒号与 # 号"
date: 2026-12-20 10:30:00
tags:
  - 前端
  - "Hexo: 指南"
description: |
  第一行说明
  第二行说明
seo:
  keywords: [blog, editor]
  noindex: false
mathjax: true
---

# 正文

内容保持原样。
`
  const { meta, body, error } = parseFrontmatter(md)
  assert.equal(error, undefined)
  assert.equal(meta.title, 'Hexo: 冒号与 # 号')
  assert.equal(meta.date, '2026-12-20 10:30:00')
  assert.deepEqual(meta.tags, ['前端', 'Hexo: 指南'])
  assert.equal(meta.description, '第一行说明\n第二行说明\n')
  assert.deepEqual(meta.seo, { keywords: ['blog', 'editor'], noindex: false })
  assert.equal(meta.mathjax, true)
  assert.equal(body, '\n# 正文\n\n内容保持原样。\n')

  const out = stringifyFrontmatter(meta, body)
  const again = parseFrontmatter(out)
  assert.deepEqual(again.meta, meta)
  assert.equal(again.body, body)
})

test('无 frontmatter 时仅返回正文，不产生空属性块', () => {
  const body = '# 标题\n\n正文'
  const res = parseFrontmatter(body)
  assert.deepEqual(res.meta, {})
  assert.equal(res.body, body)
  assert.equal(stringifyFrontmatter(res.meta, body), body)
})

test('YAML 语法错误时降级且完整保留正文', () => {
  const body = '# 正文\n不能丢'
  const md = `---\ntitle: [unclosed\n---\n${body}`
  const res = parseFrontmatter(md)
  assert.ok(res.error)
  assert.deepEqual(res.meta, {})
  assert.equal(res.body, body)
})

test('frontmatter 顶层不是映射时给出提示', () => {
  const body = '# 正文'
  const res = parseFrontmatter(`---\n- a\n- b\n---\n${body}`)
  assert.ok(res.error)
  assert.equal(res.body, body)
})

test('序列化自动转义并过滤空值', () => {
  const out = stringifyFrontmatter(
    { title: 'a: b', description: '', tags: [], custom: null, keep: '值与 "引号"' },
    '\n正文',
  )
  assert.ok(!out.includes('description:'))
  assert.ok(!out.includes('tags:'))
  assert.ok(!out.includes('custom:'))
  assert.equal(parseFrontmatter(out).meta.title, 'a: b')
  assert.equal(parseFrontmatter(out).meta.keep, '值与 "引号"')
})

test('fieldValue / arrayValue 安全展示任意 YAML 值', () => {
  assert.equal(fieldValue(null), '')
  assert.equal(fieldValue(42), '42')
  assert.equal(fieldValue(['a', 'b']), 'a, b')
  assert.equal(fieldValue({ a: 1 }), '{ a: 1 }')
  assert.deepEqual(arrayValue('前端'), ['前端'])
  assert.deepEqual(arrayValue(['a', 2]), ['a', '2'])
  assert.deepEqual(arrayValue(undefined), [])
})
