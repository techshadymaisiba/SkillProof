import { useState } from 'react'

function describedBy(id, error, hint) {
  const ids = []
  if (hint) ids.push(`${id}-hint`)
  if (error) ids.push(`${id}-error`)
  return ids.length ? ids.join(' ') : undefined
}

function FieldMessages({ id, error, hint }) {
  return (
    <>
      {hint && (
        <div id={`${id}-hint`} className="form-text">
          {hint}
        </div>
      )}
      {error && (
        <div id={`${id}-error`} className="sp-field-error">
          <i className="bi bi-exclamation-circle" aria-hidden="true"></i> {error}
        </div>
      )}
    </>
  )
}

/** Label + input + hint + error, wired together for screen readers. */
export function TextField({ id, label, error, hint, className = '', ...inputProps }) {
  return (
    <div className={`mb-3 ${className}`}>
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      <input
        id={id}
        className={`form-control${error ? ' is-invalid' : ''}`}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy(id, error, hint)}
        {...inputProps}
      />
      <FieldMessages id={id} error={error} hint={hint} />
    </div>
  )
}

/** Password input with a show/hide toggle. */
export function PasswordField({ id, label, error, hint, className = '', ...inputProps }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className={`mb-3 ${className}`}>
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      <div className="input-group">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          className={`form-control${error ? ' is-invalid' : ''}`}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy(id, error, hint)}
          {...inputProps}
        />
        <button
          type="button"
          className="btn btn-outline-secondary sp-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-label={visible ? 'Hide password' : 'Show password'}
        >
          <i className={`bi ${visible ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true"></i>
        </button>
      </div>
      <FieldMessages id={id} error={error} hint={hint} />
    </div>
  )
}

/** Multi-line text with an optional live character count. */
export function TextAreaField({ id, label, error, hint, count, limit, className = '', ...inputProps }) {
  const counterId = `${id}-count`
  const ids = [hint && `${id}-hint`, count !== undefined && counterId, error && `${id}-error`].filter(Boolean)
  return (
    <div className={`mb-3 ${className}`}>
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      <textarea
        id={id}
        className={`form-control${error ? ' is-invalid' : ''}`}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={ids.length ? ids.join(' ') : undefined}
        {...inputProps}
      />
      {hint && (
        <div id={`${id}-hint`} className="form-text">
          {hint}
        </div>
      )}
      {count !== undefined && (
        <div id={counterId} className={`form-text text-end${count > limit ? ' sp-over-limit' : ''}`}>
          {count} / {limit}
        </div>
      )}
      {error && (
        <div id={`${id}-error`} className="sp-field-error">
          <i className="bi bi-exclamation-circle" aria-hidden="true"></i> {error}
        </div>
      )}
    </div>
  )
}
