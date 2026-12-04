import { Link } from 'react-router-dom'

import { getMyProfile } from '../api/workers.js'
import { useResource } from '../api/useResource.js'
import { ROLE_ICONS, ROLES, roleLabel } from '../auth/roles.js'
import { useAuth } from '../auth/useAuth.js'
import { Loading } from '../components/ui/Feedback.jsx'

const STATUS_LABELS = { active: 'Active', suspended: 'Suspended', deactivated: 'Deactivated' }

const ROLE_INTRO = {
  [ROLES.WORKER]: 'You are signed in as a worker.',
  [ROLES.CUSTOMER]: 'You are signed in as a customer.',
  [ROLES.ADMIN]: 'You are signed in as a platform administrator.',
}

function formatDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
}

function Row({ label, children }) {
  return (
    <div className="sp-dl-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function WorkerProfileCallout() {
  const { status, data, error } = useResource('account-profile', getMyProfile)

  if (status === 'loading') return <Loading label="Checking your professional profile…" />
  if (status === 'error' && error?.response?.status !== 404) return null // not essential here

  if (status === 'error') {
    return (
      <section className="sp-callout" aria-labelledby="callout-title">
        <h2 id="callout-title" className="sp-callout-title">Your professional profile isn't ready yet.</h2>
        <p>
          Add your professional details so customers can understand what you do and what experience you
          have.
        </p>
        <Link to="/profile" className="btn btn-primary">Build my profile</Link>
      </section>
    )
  }
  return (
    <section className="sp-callout" aria-labelledby="callout-title">
      <h2 id="callout-title" className="sp-callout-title">{data.professional_name}</h2>
      <p className="mb-3">Your professional profile is live.</p>
      <div className="d-flex flex-wrap gap-2">
        <Link to="/profile" className="btn btn-primary">Edit profile</Link>
        <Link to={`/workers/${data.id}`} className="btn btn-outline-primary">View public profile</Link>
      </div>
    </section>
  )
}

export default function Account() {
  const { user } = useAuth()

  return (
    <div className="container sp-narrow sp-auth">
      <p className="sp-eyebrow">Your account</p>
      <h1 className="sp-auth-title">{user.username}</h1>
      <p className="sp-role-line">
        <span className="sp-role-badge">
          <i className={`bi ${ROLE_ICONS[user.role]} me-1`} aria-hidden="true"></i>
          {roleLabel(user.role)}
        </span>
      </p>
      <p className="text-secondary">{ROLE_INTRO[user.role]}</p>

      {user.role === ROLES.WORKER && <WorkerProfileCallout />}

      <dl className="sp-dl">
        <Row label="Username">{user.username}</Row>
        <Row label="Email">{user.email}</Row>
        <Row label="Role">{roleLabel(user.role)}</Row>
        <Row label="Account status">{STATUS_LABELS[user.account_status] ?? user.account_status}</Row>
        {user.phone_number && <Row label="Phone">{user.phone_number}</Row>}
        {user.location && <Row label="Location">{user.location}</Row>}
        <Row label="Member since">{formatDate(user.date_joined)}</Row>
      </dl>
    </div>
  )
}
