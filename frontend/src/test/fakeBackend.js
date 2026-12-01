import { AxiosError } from 'axios'

import { api, publicApi } from '../api/client.js'

/**
 * An in-memory stand-in for the Django API, used only by the tests. It follows
 * the response shapes of backend/accounts (verified against the real code):
 *   register -> 201 user, login -> { access, refresh }, refresh -> { access },
 *   me -> user, DRF-style error bodies.
 */
export function createFakeBackend() {
  const users = new Map()
  const state = {
    calls: [],
    validAccess: new Set(),
    validRefresh: new Map(),
    counter: 0,
    forcedFailures: new Map(), // url -> 'network' | 429
  }

  const publicUser = (u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    account_status: u.status,
    phone_number: '',
    location: '',
    profile_photo: null,
    date_joined: '2026-11-01T09:00:00+03:00',
  })

  function respond(config, status, data) {
    const response = { data, status, statusText: '', headers: {}, config }
    if (status < 400) return Promise.resolve(response)
    return Promise.reject(
      new AxiosError('Request failed', AxiosError.ERR_BAD_REQUEST, config, null, response),
    )
  }

  function addUser({ username, email = `${username}@example.com`, password = 'S3cure-Pass-9421', role = 'customer', status = 'active' }) {
    const user = { id: users.size + 1, username, email, password, role, status }
    users.set(username, user)
    return user
  }

  function issueTokens(user) {
    state.counter += 1
    const access = `access.${user.username}.${state.counter}`
    const refresh = `refresh.${user.username}`
    state.validAccess.add(access)
    state.validRefresh.set(refresh, user.username)
    return { access, refresh }
  }

  const authedUser = (auth) => {
    const token = auth?.replace('Bearer ', '')
    if (!token || !state.validAccess.has(token)) return null
    const user = users.get(token.split('.')[1])
    return user && user.status === 'active' ? user : null
  }

  async function adapter(config) {
    const method = config.method.toUpperCase()
    const url = config.url
    const body = config.data ? JSON.parse(config.data) : {}
    const auth = config.headers?.get?.('Authorization') ?? config.headers?.Authorization
    state.calls.push({ method, url, body, auth })

    const forced = state.forcedFailures.get(url)
    if (forced === 'network') {
      throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
    }
    if (forced === 429) {
      return respond(config, 429, { detail: 'Request was throttled. Expected available in 40 seconds.' })
    }

    if (method === 'POST' && url === '/auth/register/') {
      const errors = {}
      if (!['worker', 'customer'].includes(body.role)) {
        errors.role = [body.role ? `"${body.role}" is not a valid choice.` : 'This field is required.']
      }
      if (!body.username) errors.username = ['This field is required.']
      else if (users.has(body.username)) errors.username = ['A user with that username already exists.']
      if (!body.email) errors.email = ['This field is required.']
      else if ([...users.values()].some((u) => u.email.toLowerCase() === body.email.toLowerCase())) {
        errors.email = ['A user with this email already exists.']
      }
      if (!body.password) errors.password = ['This field is required.']
      else if (body.password.length < 8) {
        errors.password = ['This password is too short. It must contain at least 8 characters.']
      }
      if (Object.keys(errors).length) return respond(config, 400, errors)
      return respond(config, 201, publicUser(addUser(body)))
    }

    if (method === 'POST' && url === '/auth/login/') {
      const user = users.get(body.username)
      if (!user || user.password !== body.password || user.status !== 'active') {
        return respond(config, 401, { detail: 'No active account found with the given credentials' })
      }
      return respond(config, 200, issueTokens(user))
    }

    if (method === 'POST' && url === '/auth/refresh/') {
      const username = state.validRefresh.get(body.refresh)
      const user = username && users.get(username)
      if (!user || user.status !== 'active') {
        return respond(config, 401, { detail: 'Token is invalid or expired', code: 'token_not_valid' })
      }
      state.counter += 1
      const access = `access.${user.username}.${state.counter}`
      state.validAccess.add(access)
      return respond(config, 200, { access })
    }

    if (method === 'GET' && url === '/auth/me/') {
      const user = authedUser(auth)
      if (!user) return respond(config, 401, { detail: 'Authentication credentials were not provided.' })
      return respond(config, 200, publicUser(user))
    }

    return respond(config, 404, { detail: 'Not found.' })
  }

  api.defaults.adapter = adapter
  publicApi.defaults.adapter = adapter

  return {
    state,
    addUser,
    users,
    /** Simulate a user who signed in earlier: returns their tokens. */
    signInAs: (spec) => {
      const user = users.get(spec.username) ?? addUser(spec)
      return issueTokens(user)
    },
    expireAccessTokens: () => state.validAccess.clear(),
    revokeRefreshTokens: () => state.validRefresh.clear(),
    suspend: (username) => {
      users.get(username).status = 'suspended'
    },
    failWith: (url, kind) => state.forcedFailures.set(url, kind),
    callsTo: (url) => state.calls.filter((c) => c.url === url),
  }
}
