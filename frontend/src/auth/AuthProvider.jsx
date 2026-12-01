import { useCallback, useEffect, useMemo, useState } from 'react'

import { fetchCurrentUser, loginRequest, registerRequest } from '../api/auth.js'
import { isAuthRejection, refreshAccessToken, setSessionExpiredHandler } from '../api/client.js'
import { AuthContext } from './authContext.js'
import {
  clearSession,
  getRefreshToken,
  setAccessToken,
  setRefreshToken,
} from './tokenStore.js'

/**
 * The single source of truth for who is signed in.
 *
 * status: 'loading' (restoring a session) | 'authenticated' | 'unauthenticated'
 * notice: { variant, text } for a message the login page should show, or null
 */
export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')
  const [notice, setNotice] = useState(null)

  // The API client tells us when a session ended and could not be renewed.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null)
      setStatus('unauthenticated')
      setNotice({ variant: 'warning', text: 'Your session has expired. Please log in again.' })
    })
    return () => setSessionExpiredHandler(null)
  }, [])

  // Restore a session after a page reload using the stored refresh token.
  useEffect(() => {
    let cancelled = false

    async function restore() {
      if (!getRefreshToken()) {
        setStatus('unauthenticated')
        return
      }
      try {
        await refreshAccessToken()
        const me = await fetchCurrentUser()
        if (!cancelled) {
          setUser(me)
          setStatus('authenticated')
        }
      } catch (error) {
        if (cancelled) return
        if (isAuthRejection(error)) {
          clearSession()
        } else {
          setNotice({
            variant: 'warning',
            text: "We couldn't reach SkillProof to restore your session. Please try again.",
          })
        }
        setUser(null)
        setStatus('unauthenticated')
      }
    }

    restore()
    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(async ({ username, password, remember = false }) => {
    const tokens = await loginRequest({ username, password })
    setAccessToken(tokens.access)
    setRefreshToken(tokens.refresh, { remember })
    try {
      const me = await fetchCurrentUser()
      setUser(me)
      setStatus('authenticated')
      setNotice(null)
      return me
    } catch (error) {
      clearSession()
      throw error
    }
  }, [])

  // Registration creates the account only; the backend does not sign the user in.
  const register = useCallback((values) => registerRequest(values), [])

  // There is no logout endpoint: the tokens are discarded on this device. (The refresh
  // token itself stays valid on the server until it expires; see the README.)
  const logout = useCallback(() => {
    clearSession()
    setUser(null)
    setStatus('unauthenticated')
    setNotice({ variant: 'info', text: 'You have been logged out.' })
  }, [])

  const clearNotice = useCallback(() => setNotice(null), [])

  const value = useMemo(
    () => ({
      user,
      status,
      isLoading: status === 'loading',
      isAuthenticated: status === 'authenticated',
      notice,
      clearNotice,
      login,
      register,
      logout,
    }),
    [user, status, notice, clearNotice, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
