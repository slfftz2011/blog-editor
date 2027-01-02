import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchActionRuns, runState, formatDuration, formatRunTime } from '../.test-dist/actions.js'

const cfg = { owner: 'o', repo: 'r', branch: 'dev', token: 't' }
const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

test('P2-9: 解析构建记录状态、耗时与链接', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    assert.match(url, /\/repos\/o\/r\/actions\/runs\?per_page=6$/)
    assert.equal(init.headers.Authorization, 'Bearer t')
    return json({
      total_count: 12,
      workflow_runs: [
        {
          id: 101,
          name: 'Deploy Blog',
          status: 'completed',
          conclusion: 'success',
          created_at: '2026-12-20T08:00:00Z',
          run_started_at: '2026-12-20T08:00:05Z',
          updated_at: '2026-12-20T08:02:05Z',
          html_url: 'https://github.com/o/r/actions/runs/101',
          head_branch: 'dev',
          event: 'push',
        },
      ],
    })
  }
  try {
    const { runs, totalCount } = await fetchActionRuns(cfg)
    assert.equal(totalCount, 12)
    assert.equal(runs.length, 1)
    assert.equal(runs[0].name, 'Deploy Blog')
    assert.equal(runs[0].durationMs, 120000)
    assert.equal(runs[0].headBranch, 'dev')
    assert.equal(runState(runs[0]).label, '成功')
  } finally {
    globalThis.fetch = original
  }
})

test('权限不足或未启用 Actions 时给出明确指引', async () => {
  const original = globalThis.fetch
  try {
    globalThis.fetch = async () => json({ message: 'Forbidden' }, 403)
    await assert.rejects(fetchActionRuns(cfg), /Actions（只读）权限/)
    globalThis.fetch = async () => json({ message: 'Not Found' }, 404)
    await assert.rejects(fetchActionRuns(cfg), /未启用 Actions/)
  } finally {
    globalThis.fetch = original
  }
})

test('状态映射与耗时格式化', () => {
  assert.deepEqual(runState({ status: 'in_progress', conclusion: null }), { label: '运行中', tone: 'info' })
  assert.deepEqual(runState({ status: 'completed', conclusion: 'failure' }), { label: '失败', tone: 'error' })
  assert.deepEqual(runState({ status: 'completed', conclusion: 'cancelled' }), { label: '已取消', tone: 'warning' })
  assert.equal(formatDuration(0), '—')
  assert.equal(formatDuration(45000), '45 秒')
  assert.equal(formatDuration(130000), '2 分 10 秒')
  assert.equal(formatDuration(3720000), '1 时 2 分')
  assert.match(formatRunTime('2026-12-20T08:00:00Z'), /12\/20 \d{2}:\d{2}/)
})
