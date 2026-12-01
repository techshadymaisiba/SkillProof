import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { Loading } from '../components/ui/Feedback.jsx'
import { useAuth } from './useAuth.js'

/**
 * Login and registration make no sense once signed in. Send people on to where
 * they were headed (set by ProtectedRoute) or to their account.
 */
export default function PublicOnlyRoute() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <Loading fullPage label="Checking your session…" />
  if (status === 'authenticated') {
    return <Navigate to={location.state?.from ?? '/account'} replace />
  }
  return <Outlet />
}
