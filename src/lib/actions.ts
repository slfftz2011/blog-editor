import type { RepoConfig } from '../types'
import { headers as githubHeaders } from './github'

const API = 'https://api.github.com'

export interface ActionRun {
  id: number
  name: string
  status: string
  conclusion: string | null
  createdAt: string
  durationMs: number
  htmlUrl: string
  headBranch: string
  event: string
}

export interface ActionRunsResult {
  runs: ActionRun[]
  totalCount: number
}

/** P2-9: 读取仓库最近的工作流运行记录，用于在应用内查看构建状态与耗时 */
export async function fetchActionRuns(cfg: RepoConfig, perPage = 6): Promise<ActionRunsResult> {
  const url = `${API}/repos/${cfg.owner}/${cfg.repo}/actions/runs?per_page=${perPage}`
  const res = await fetch(url, { headers: githubHeaders(cfg.token) })
  if (res.status === 403) {
    throw new Error('读取构建记录需要 PAT 开启 Actions（只读）权限')
  }
  if (res.status === 404) {
    throw new Error('仓库未启用 Actions，或当前 PAT 无权查看')
  }
  if (!res.ok) throw new Error(`读取构建记录失败：HTTP ${res.status}`)

  const data = await res.json()
  const runs: ActionRun[] = (data.workflow_runs || []).map((r: any) => {
    const start = Date.parse(r.run_started_at || r.created_at || '')
    const end = Date.parse(r.updated_at || '')
    const durationMs = Number.isFinite(start) && Number.isFinite(end) && end >= start ? end - start : 0
    return {
      id: r.id,
      name: r.name || r.display_title || '工作流',
      status: r.status || '',
      conclusion: r.conclusion || null,
      createdAt: r.created_at || '',
      durationMs,
      htmlUrl: r.html_url || '',
      headBranch: r.head_branch || '',
      event: r.event || '',
    }
  })
  return { runs, totalCount: data.total_count ?? runs.length }
}

const CONCLUSION_LABEL: Record<string, string> = {
  success: '成功',
  failure: '失败',
  cancelled: '已取消',
  skipped: '已跳过',
  timed_out: '超时',
  neutral: '中性',
  stale: '已过期',
  action_required: '需操作',
  startup_failure: '启动失败',
}

const STATUS_LABEL: Record<string, string> = {
  queued: '排队中',
  in_progress: '运行中',
  waiting: '等待中',
  pending: '待执行',
  requested: '请求中',
}

export function runState(run: Pick<ActionRun, 'status' | 'conclusion'>): {
  label: string
  tone: 'success' | 'error' | 'warning' | 'info'
} {
  const key = run.conclusion || run.status
  if (key === 'success') return { label: '成功', tone: 'success' }
  if (['failure', 'timed_out', 'startup_failure'].includes(key)) return { label: CONCLUSION_LABEL[key] || '失败', tone: 'error' }
  if (['cancelled', 'action_required'].includes(key)) return { label: CONCLUSION_LABEL[key] || '已取消', tone: 'warning' }
  if (['in_progress', 'queued', 'waiting', 'pending', 'requested'].includes(key)) {
    return { label: STATUS_LABEL[key] || '进行中', tone: 'info' }
  }
  return { label: CONCLUSION_LABEL[key] || '未知', tone: 'info' }
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—'
  const sec = Math.round(ms / 1000)
  if (sec < 60) return `${sec} 秒`
  const min = Math.floor(sec / 60)
  const rest = sec % 60
  if (min < 60) return `${min} 分 ${rest} 秒`
  return `${Math.floor(min / 60)} 时 ${min % 60} 分`
}

export function formatRunTime(iso: string): string {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const d = new Date(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
