import { useCallback, useEffect, useState } from 'react'
import type { RepoConfig } from '../types'
import { fetchActionRuns, runState, formatDuration, formatRunTime, type ActionRun } from '../lib/actions'
import { openExternal } from '../lib/external'
import { Spinner } from './Spinner'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faRotateRight, faArrowUpRightFromSquare, faCircleInfo } from '@fortawesome/free-solid-svg-icons'

interface Props {
  config: RepoConfig
  /** 紧凑模式：文章列表顶部只展示最近一次构建 */
  compact?: boolean
  onOpenDetails?: () => void
}

export default function ActionRunsPanel({ config, compact = false, onOpenDetails }: Props) {
  const [runs, setRuns] = useState<ActionRun[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetchActionRuns(config, compact ? 1 : 6)
      setRuns(res.runs)
    } catch (e: any) {
      setRuns([])
      setError(e.message || '无法读取构建状态')
    } finally {
      setLoading(false)
    }
  }, [config, compact])

  useEffect(() => {
    if (config.owner && config.repo && config.token) void load()
  }, [load])

  if (compact) {
    if (loading && runs.length === 0) {
      return <div className="action-strip action-strip--muted"><Spinner size="sm" inline label="读取构建状态…" /></div>
    }
    if (error || runs.length === 0) {
      return (
        <div className="action-strip action-strip--muted">
          <FontAwesomeIcon icon={faCircleInfo} />
          <span className="action-strip__name">{error || '暂无构建记录'}</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void load()}>重试</button>
        </div>
      )
    }
    const run = runs[0]
    const state = runState(run)
    return (
      <div className="action-strip">
        <span className={`action-badge action-badge--${state.tone}`}>{state.label}</span>
        <span className="action-strip__name">{run.name}</span>
        <span className="action-strip__meta">耗时 {formatDuration(run.durationMs)}</span>
        {onOpenDetails && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onOpenDetails}>详情</button>
        )}
        <button
          type="button"
          className="btn btn--icon btn--ghost"
          title="刷新构建状态"
          onClick={() => void load()}
          disabled={loading}
        >
          <FontAwesomeIcon icon={faRotateRight} spin={loading} />
        </button>
      </div>
    )
  }

  return (
    <section className="settings-group">
      <div className="settings-group__label row row--between">
        <span>Actions 构建状态</span>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => void load()}
          disabled={loading}
        >
          <FontAwesomeIcon icon={faRotateRight} spin={loading} style={{ marginRight: 6 }} /> 刷新
        </button>
      </div>
      <p className="field__hint" style={{ marginBottom: 'var(--space-3)' }}>
        直接显示最近工作流运行的状态与耗时，无需跳转到网页端。读取需 PAT 具备 Actions 只读权限。
      </p>
      {loading && runs.length === 0 && <Spinner inline label="读取构建记录…" />}
      {error && <div className="alert alert--warning">{error}</div>}
      {!loading && !error && runs.length === 0 && <div className="empty">暂无构建记录</div>}
      {runs.length > 0 && (
        <ul className="action-list">
          {runs.map(run => {
            const state = runState(run)
            return (
              <li key={run.id} className="action-run">
                <div className="action-run__top">
                  <span className={`action-badge action-badge--${state.tone}`}>{state.label}</span>
                  {run.htmlUrl ? (
                    <button
                      type="button"
                      className="action-run__name"
                      onClick={() => void openExternal(run.htmlUrl)}
                      title="在浏览器中查看该次运行"
                    >
                      {run.name} <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                    </button>
                  ) : (
                    <span className="action-run__name">{run.name}</span>
                  )}
                  <span className="action-run__meta">{formatDuration(run.durationMs)} · {formatRunTime(run.createdAt)}</span>
                </div>
                <div className="action-run__sub">{run.headBranch || '—'} · {run.event || 'workflow'}</div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
