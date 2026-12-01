import { ROLE_ICONS, ROLES, roleLabel } from '../auth/roles.js'
import { useAuth } from '../auth/useAuth.js'

const STATUS_LABELS = { active: 'Active', suspended: 'Suspended', deactivated: 'Deactivated' }

const ROLE_INTRO = {
  [ROLES.WORKER]: 'You are signed in as a worker. Your professional profile will be built from here in a later stage.',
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
