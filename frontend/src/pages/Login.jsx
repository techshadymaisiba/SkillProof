import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { ErrorAlert, Notice } from '../components/ui/Feedback.jsx'
import { PasswordField, TextField } from '../components/ui/FormFields.jsx'

export default function Login() {
  const { login, notice, clearNotice } = useAuth()
  const location = useLocation()
  const arrival = location.state ?? {}

  const [username, setUsername] = useState(arrival.username ?? '')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const errorRef = useRef(null)

  useEffect(() => {
    if (formError) errorRef.current?.focus()
  }, [formError])

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return

    const found = {}
    if (!username.trim()) found.username = 'Enter your username.'
    if (!password) found.password = 'Enter your password.'
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length > 0) return

    setSubmitting(true)
    try {
      // On success the route guard moves the user on (to where they were going, or /account).
      await login({ username: username.trim(), password, remember })
    } catch (error) {
      const parsed = parseApiError(error, {
        unauthorized: 'Incorrect username or password, or this account is not active.',
      })
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
      setSubmitting(false)
    }
  }

  return (
    <div className="container sp-auth">
      <div className="row justify-content-center">
        <div className="col-12 col-md-8 col-lg-6 col-xl-5">
          <p className="sp-eyebrow">Welcome back</p>
          <h1 className="sp-auth-title">Log in to SkillProof</h1>

          {arrival.registered && (
            <Notice variant="success">Your account is ready. Log in to continue.</Notice>
          )}
          {notice && (
            <Notice variant={notice.variant} onDismiss={clearNotice}>
              {notice.text}
            </Notice>
          )}

          <div ref={errorRef} tabIndex="-1" className="sp-focus-target">
            <ErrorAlert message={formError} />
          </div>

          <form onSubmit={handleSubmit} noValidate>
            <TextField
              id="login-username"
              label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              error={errors.username}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck="false"
              required
            />
            <PasswordField
              id="login-password"
              label="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              autoComplete="current-password"
              required
            />

            <div className="form-check mb-4">
              <input
                id="login-remember"
                type="checkbox"
                className="form-check-input"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                aria-describedby="login-remember-hint"
              />
              <label className="form-check-label" htmlFor="login-remember">
                Keep me signed in on this device
              </label>
              <div id="login-remember-hint" className="form-text">
                Only use this on a device you trust. Otherwise you are signed out when you close the tab.
              </div>
            </div>

            <button type="submit" className="btn btn-primary w-100" disabled={submitting}>
              {submitting ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
                  Logging in…
                </>
              ) : (
                'Log in'
              )}
            </button>
          </form>

          <p className="sp-auth-switch">
            New to SkillProof? <Link to="/register">Create an account</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
