import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faSpinner } from '@fortawesome/free-solid-svg-icons'

interface Props {
  label?: string
  size?: 'sm' | 'md' | 'lg'
  inline?: boolean
  className?: string
}

/** 统一的加载指示器：旋转图标 + 可选文案，自动适配浅/深色主题 */
export function Spinner({ label, size = 'md', inline = false, className = '' }: Props) {
  return (
    <span
      className={`spinner-wrap ${inline ? 'spinner-wrap--inline' : ''} ${className}`}
      role="status"
      aria-live="polite"
    >
      <FontAwesomeIcon icon={faSpinner} spin className={`spinner spinner--${size}`} />
      {label && <span className="spinner-label">{label}</span>}
    </span>
  )
}
