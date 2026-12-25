import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTriangleExclamation, faXmark } from '@fortawesome/free-solid-svg-icons'
import { Spinner } from './Spinner'

interface Props {
  open: boolean
  title: string
  description?: string
  bullets?: string[]
  confirmText?: string
  cancelText?: string
  /** 危险操作二次校验：要求用户输入该字符串才能确认（例如仓库名） */
  requireInput?: string
  inputLabel?: string
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** P0-4: 破坏性操作二次确认弹窗，支持输入目标名称解锁确认按钮 */
export function ConfirmDialog({
  open,
  title,
  description,
  bullets,
  confirmText = '确认执行',
  cancelText = '取消',
  requireInput,
  inputLabel,
  loading = false,
  onConfirm,
  onCancel,
}: Props) {
  const [typed, setTyped] = useState('')

  useEffect(() => {
    if (open) setTyped('')
  }, [open])

  if (!open) return null

  const canConfirm = !requireInput || typed.trim() === requireInput

  return (
    <div
      className="modal-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !loading) onCancel()
      }}
    >
      <div className="modal-card" role="alertdialog" aria-modal="true" aria-label={title}>
        <div className="modal-card__head">
          <span className="modal-card__icon">
            <FontAwesomeIcon icon={faTriangleExclamation} />
          </span>
          <h3 className="modal-card__title">{title}</h3>
          <button
            className="btn btn--icon btn--ghost modal-card__close"
            onClick={onCancel}
            disabled={loading}
            aria-label="关闭"
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>

        {description && <p className="modal-card__desc">{description}</p>}

        {bullets && bullets.length > 0 && (
          <ul className="modal-card__bullets">
            {bullets.map((b, i) => <li key={i}>{b}</li>)}
          </ul>
        )}

        {requireInput && (
          <div className="field" style={{ marginTop: 'var(--space-3)' }}>
            <label className="field__label">
              {inputLabel || '请输入确认文字'}：<code>{requireInput}</code>
            </label>
            <input
              className="input"
              value={typed}
              onChange={e => setTyped(e.target.value)}
              placeholder={requireInput}
              autoComplete="off"
              disabled={loading}
            />
          </div>
        )}

        <div className="modal-card__actions">
          <button className="btn btn--ghost" onClick={onCancel} disabled={loading}>
            {cancelText}
          </button>
          <button
            className="btn btn--danger"
            onClick={onConfirm}
            disabled={!canConfirm || loading}
          >
            {loading ? <Spinner size="sm" inline /> : confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
