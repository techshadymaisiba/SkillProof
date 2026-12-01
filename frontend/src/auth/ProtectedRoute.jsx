import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { EmptyState, Loading } from '../components/ui/Feedback.jsx'
import { roleLabel } from './roles.js'
import { useAuth } from './useAuth.js'

/**
 * Wrap routes that need a signed-in user. Pass `roles` to also require one of
 * those roles. This is a convenience for the user interface only; the backend
 * enforces permissions on every API call.
 */
export default function ProtectedRoute({ roles }) {
  const { status, user } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <Loading fullPage label="Checking your session…" />
  }
  if (status !== 'authenticated') {
    // Remember where they were going so login can send them back.
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="container sp-narrow py-5">
        <EmptyState
          icon="bi-lock"
          title="This page isn't available for your account"
          actionTo="/account"
          actionLabel="Go to your account"
        >
          You are signed in as a {roleLabel(user.role).toLowerCase()}, and this area is for a different
          kind of account.
        </EmptyState>
      </div>
    )
  }
  return <Outlet />
}
