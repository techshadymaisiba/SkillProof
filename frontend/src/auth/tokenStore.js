/**
 * Where the JWTs live.
 *
 * The Django API returns tokens in JSON; it does not set HttpOnly cookies. So:
 *  - the short-lived ACCESS token is kept in memory only (never persisted);
 *  - the REFRESH token has to survive a page reload to restore the session, so
 *    it is kept in browser storage: localStorage if the user chose "keep me
 *    signed in", otherwise sessionStorage (cleared when the tab closes).
 *
 * Any script running on the page (for example through an XSS bug) can read
 * browser storage. This is weaker than an HttpOnly cookie; see the README.
 * Passwords are never stored.
 */

const REFRESH_KEY = 'skillproof.refresh'

let accessToken = null

// Storage can throw (private mode, blocked cookies). Treat that as "no value".
function attempt(fn) {
  try {
    return fn()
  } catch {
    return null
  }
}

export const getAccessToken = () => accessToken

export const setAccessToken = (token) => {
  accessToken = token
}

export function getRefreshToken() {
  return (
    attempt(() => sessionStorage.getItem(REFRESH_KEY)) ??
    attempt(() => localStorage.getItem(REFRESH_KEY))
  )
}

function removeRefreshToken() {
  attempt(() => sessionStorage.removeItem(REFRESH_KEY))
  attempt(() => localStorage.removeItem(REFRESH_KEY))
}

export function setRefreshToken(token, { remember = false } = {}) {
  removeRefreshToken()
  attempt(() => (remember ? localStorage : sessionStorage).setItem(REFRESH_KEY, token))
}

// If the server ever rotates the refresh token, keep it where the old one was.
export function replaceRefreshToken(token) {
  const remembered = attempt(() => localStorage.getItem(REFRESH_KEY)) !== null
  setRefreshToken(token, { remember: remembered })
}

export function clearSession() {
  accessToken = null
  removeRefreshToken()
}
