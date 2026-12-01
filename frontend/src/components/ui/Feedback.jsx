import { Link } from 'react-router-dom'

/** Spinner with an accessible label. */
export function Loading({ label = 'Loading…', fullPage = false }) {
  return (
    <div
      className={`sp-loading${fullPage ? ' sp-loading-page' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="spinner-border spinner-border-sm" aria-hidden="true"></span>
      <span>{label}</span>
    </div>
  )
}

const NOTICE_ICONS = {
  success: 'bi-check-circle',
  danger: 'bi-exclamation-octagon',
  info: 'bi-info-circle',
  warning: 'bi-exclamation-triangle',
}

/** Inline message. Errors are announced immediately; the rest politely. */
export function Notice({ variant = 'info', children, onDismiss, className = '' }) {
  return (
    <div
      className={`alert alert-${variant} sp-notice d-flex align-items-start gap-2 ${className}`}
      role={variant === 'danger' ? 'alert' : 'status'}
    >
      <i className={`bi ${NOTICE_ICONS[variant]} sp-notice-icon`} aria-hidden="true"></i>
      <div className="flex-grow-1">{children}</div>
      {onDismiss && (
        <button type="button" className="btn-close" aria-label="Dismiss message" onClick={onDismiss} />
      )}
    </div>
  )
}

export function SuccessNotice(props) {
  return <Notice variant="success" {...props} />
}

/** Error message with an optional retry. Pass the text from parseApiError(). */
export function ErrorAlert({ message, onRetry, className }) {
  if (!message) return null
  return (
    <Notice variant="danger" className={className}>
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="btn btn-link btn-sm p-0 ms-2 align-baseline" onClick={onRetry}>
          Try again
        </button>
      )}
    </Notice>
  )
}

/** A calm "nothing here" screen with an optional action. */
export function EmptyState({ icon = 'bi-compass', title, children, actionTo, actionLabel }) {
  return (
    <div className="sp-empty text-center">
      <i className={`bi ${icon} sp-empty-icon`} aria-hidden="true"></i>
      <h1 className="h3">{title}</h1>
      {children && <p className="text-secondary mb-4">{children}</p>}
      {actionTo && (
        <Link to={actionTo} className="btn btn-primary">
          {actionLabel}
        </Link>
      )}
    </div>
  )
}
