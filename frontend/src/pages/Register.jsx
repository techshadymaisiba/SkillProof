import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { ROLES, ROLE_ICONS, SELF_REGISTRATION_ROLES, roleLabel } from '../auth/roles.js'
import { useAuth } from '../auth/useAuth.js'
import { ErrorAlert } from '../components/ui/Feedback.jsx'
import { PasswordField, TextField } from '../components/ui/FormFields.jsx'

const ROLE_COPY = {
  [ROLES.WORKER]: {
    title: "I'm a skilled worker",
    text: 'Build a record of the work you do.',
  },
  [ROLES.CUSTOMER]: {
    title: "I'm a customer",
    text: 'Find and work with skilled people.',
  },
}

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/

// Only checks that fix obvious slips instantly. The backend decides everything else
// (uniqueness, password strength, which roles are allowed).
function validate(values) {
  const errors = {}
  if (!values.role) errors.role = "Choose whether you're joining as a worker or a customer."
  if (!values.username.trim()) errors.username = 'Choose a username.'
  if (!values.email.trim()) errors.email = 'Enter your email address.'
  else if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = 'Enter a valid email address.'
  if (!values.password) errors.password = 'Choose a password.'
  if (!values.confirm) errors.confirm = 'Type your password again to confirm it.'
  else if (values.password !== values.confirm) errors.confirm = "The passwords don't match."
  return errors
}

export default function Register() {
  const { register, clearNotice } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const requestedRole = params.get('role')
  const [values, setValues] = useState({
    role: SELF_REGISTRATION_ROLES.includes(requestedRole) ? requestedRole : '',
    username: '',
    email: '',
    password: '',
    confirm: '',
  })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const errorRef = useRef(null)

  useEffect(() => {
    if (formError) errorRef.current?.focus()
  }, [formError])

  const set = (name) => (event) => setValues((v) => ({ ...v, [name]: event.target.value }))

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return

    const found = validate(values)
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length > 0) {
      setFormError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    try {
      await register({
        username: values.username.trim(),
        email: values.email.trim(),
        password: values.password,
        role: values.role,
      })
      // Registering does not sign anyone in, so continue to login.
      clearNotice()
      navigate('/login', { replace: true, state: { registered: true, username: values.username.trim() } })
    } catch (error) {
      const parsed = parseApiError(error)
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
      setSubmitting(false)
    }
  }

  return (
    <div className="container sp-auth">
      <div className="row justify-content-center">
        <div className="col-12 col-md-9 col-lg-7 col-xl-6">
          <p className="sp-eyebrow">Join SkillProof</p>
          <h1 className="sp-auth-title">Create your account</h1>

          <div ref={errorRef} tabIndex="-1" className="sp-focus-target">
            <ErrorAlert message={formError} />
          </div>

          <form onSubmit={handleSubmit} noValidate>
            <fieldset className="mb-4">
              <legend className="form-label">How will you use SkillProof?</legend>
              <div className="row g-2">
                {SELF_REGISTRATION_ROLES.map((role) => {
                  const selected = values.role === role
                  return (
                    <div className="col-12 col-sm-6" key={role}>
                      <label className={`sp-choice${selected ? ' is-selected' : ''}`}>
                        <input
                          type="radio"
                          name="role"
                          value={role}
                          checked={selected}
                          onChange={set('role')}
                          className="visually-hidden"
                          aria-describedby={errors.role ? 'role-error' : undefined}
                        />
                        <i className={`bi ${ROLE_ICONS[role]} sp-choice-icon`} aria-hidden="true"></i>
                        <span className="sp-choice-title">{ROLE_COPY[role].title}</span>
                        <span className="sp-choice-text">{ROLE_COPY[role].text}</span>
                        <span className="visually-hidden">({roleLabel(role)} account)</span>
                      </label>
                    </div>
                  )
                })}
              </div>
              {errors.role && (
                <div id="role-error" className="sp-field-error mt-2">
                  <i className="bi bi-exclamation-circle" aria-hidden="true"></i> {errors.role}
                </div>
              )}
            </fieldset>

            <div className="row">
              <TextField
                id="register-username"
                label="Username"
                className="col-12 col-sm-6"
                value={values.username}
                onChange={set('username')}
                error={errors.username}
                hint="You'll use this to log in."
                autoComplete="username"
                autoCapitalize="none"
                spellCheck="false"
                required
              />
              <TextField
                id="register-email"
                label="Email address"
                type="email"
                className="col-12 col-sm-6"
                value={values.email}
                onChange={set('email')}
                error={errors.email}
                autoComplete="email"
                required
              />
            </div>

            <div className="row">
              <PasswordField
                id="register-password"
                label="Password"
                className="col-12 col-sm-6"
                value={values.password}
                onChange={set('password')}
                error={errors.password}
                autoComplete="new-password"
                required
              />
              <PasswordField
                id="register-confirm"
                label="Confirm password"
                className="col-12 col-sm-6"
                value={values.confirm}
                onChange={set('confirm')}
                error={errors.confirm}
                autoComplete="new-password"
                required
              />
            </div>

            <button type="submit" className="btn btn-primary w-100 mt-2" disabled={submitting}>
              {submitting ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
                  Creating your account…
                </>
              ) : (
                'Create account'
              )}
            </button>
          </form>

          <p className="sp-auth-switch">
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
