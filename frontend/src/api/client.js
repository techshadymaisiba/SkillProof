import axios from 'axios'

import {
  clearSession,
  getAccessToken,
  getRefreshToken,
  replaceRefreshToken,
  setAccessToken,
} from '../auth/tokenStore.js'

// The API location comes from the environment (see .env.example); nothing else
// in the app hardcodes a URL.
const baseURL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')

const config = {
  baseURL,
  timeout: 10000,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
}

/** For endpoints that must work without a session: register, login, refresh. No interceptors. */
export const publicApi = axios.create(config)

/** For authenticated endpoints. Adds the access token and refreshes it once on a 401. */
export const api = axios.create(config)

let onSessionExpired = () => {}

/** AuthProvider registers here to learn that the session ended and could not be renewed. */
export function setSessionExpiredHandler(handler) {
  onSessionExpired = handler || (() => {})
}

// One refresh at a time: concurrent 401s share a single request.
let refreshPromise = null

export function refreshAccessToken() {
  if (!refreshPromise) {
    const refresh = getRefreshToken()
    if (!refresh) {
      return Promise.reject(new Error('No refresh token available'))
    }
    refreshPromise = publicApi
      .post('/auth/refresh/', { refresh })
      .then(({ data }) => {
        setAccessToken(data.access)
        if (data.refresh) replaceRefreshToken(data.refresh)
        return data.access
      })
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

/** True when the server definitively rejected the credentials, as opposed to a network or server fault. */
export function isAuthRejection(error) {
  return [400, 401, 403].includes(error?.response?.status)
}

api.interceptors.request.use((request) => {
  const token = getAccessToken()
  if (token) request.headers.Authorization = `Bearer ${token}`
  return request
})

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config
    const unauthorized = error.response?.status === 401

    // Only retry once per request (prevents refresh loops), and only when there
    // is a session to renew.
    if (!unauthorized || !original || original._retried || !getRefreshToken()) {
      return Promise.reject(error)
    }
    original._retried = true

    try {
      const token = await refreshAccessToken()
      original.headers.Authorization = `Bearer ${token}`
      return api(original)
    } catch (refreshError) {
      // Refresh is done through publicApi, so a failure here cannot recurse.
      if (isAuthRejection(refreshError)) {
        clearSession()
        onSessionExpired()
      }
      return Promise.reject(error)
    }
  },
)
