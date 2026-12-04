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
    delays: new Map(), // url -> milliseconds
    saves: 0,
  }
  const profiles = new Map() // username -> profile
  let profileCounter = 0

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


  const AVAILABILITY_LABELS = { available: 'Available', busy: 'Busy', unavailable: 'Unavailable' }
  const stamp = () => new Date(Date.UTC(2026, 11, 1, 10, 0, ++state.saves)).toISOString()

  const publicProfile = (p) => ({
    id: p.id,
    professional_name: p.professional_name,
    headline: p.headline,
    bio: p.bio,
    years_of_experience: p.years_of_experience,
    availability_status: p.availability_status,
    availability_label: AVAILABILITY_LABELS[p.availability_status],
    location: p.location,
    profile_photo: p.profile_photo,
  })
  const privateProfile = (p) => ({
    ...publicProfile(p),
    phone_number: p.phone_number,
    created_at: p.created_at,
    updated_at: p.updated_at,
  })

  // Same rules and messages as the Django serializer (backend/workers/serializers.py).
  function profileErrors(body, { partial }) {
    const errors = {}
    if ('professional_name' in body || !partial) {
      const name = (body.professional_name ?? '').trim()
      if (!name) errors.professional_name = [body.professional_name === undefined ? 'This field is required.' : 'This field may not be blank.']
      else if (name.length > 100) errors.professional_name = ['Ensure this field has no more than 100 characters.']
    }
    if ('years_of_experience' in body) {
      const years = Number(body.years_of_experience)
      if (!Number.isInteger(years)) errors.years_of_experience = ['A valid integer is required.']
      else if (years < 0) errors.years_of_experience = ['Ensure this value is greater than or equal to 0.']
      else if (years > 60) errors.years_of_experience = ['Ensure this value is less than or equal to 60.']
    }
    if ('availability_status' in body && !AVAILABILITY_LABELS[body.availability_status]) {
      errors.availability_status = [`"${body.availability_status}" is not a valid choice.`]
    }
    if (body.phone_number && !/^\+?\d{7,15}$/.test(body.phone_number.replace(/[\s\-().]/g, ''))) {
      errors.phone_number = ['Enter a valid phone number, for example +254 712 345 678.']
    }
    // Django opens the bytes with Pillow, so a file can be image-typed yet still be rejected.
    if (
      typeof File !== 'undefined' &&
      body.profile_photo instanceof File &&
      (!body.profile_photo.type.startsWith('image/') || body.profile_photo.name.includes('corrupt'))
    ) {
      errors.profile_photo = ['Upload a valid image. The file you uploaded was either not an image or a corrupted image.']
    }
    return errors
  }

  function applyProfile(profile, body) {
    for (const field of ['professional_name', 'headline', 'bio', 'location', 'phone_number', 'availability_status']) {
      if (field in body) profile[field] = body[field]
    }
    if ('years_of_experience' in body) profile.years_of_experience = Number(body.years_of_experience)
    if ('profile_photo' in body) {
      profile.profile_photo =
        typeof File !== 'undefined' && body.profile_photo instanceof File
          ? `http://localhost/media/account_photos/${body.profile_photo.name}`
          : null
    }
    profile.updated_at = stamp()
    return profile
  }

  function handleWorkers(config, method, target, body, auth) {
    if (target !== 'me') {
      // Public, read-only.
      if (method !== 'GET') return respond(config, 405, { detail: `Method "${method}" not allowed.` })
      const owner = [...profiles.entries()].find(([, p]) => String(p.id) === target)
      const account = owner && users.get(owner[0])
      if (!account || account.status !== 'active') return respond(config, 404, { detail: 'No WorkerProfile matches the given query.' })
      return respond(config, 200, publicProfile(owner[1]))
    }

    const user = authedUser(auth)
    if (!user) return respond(config, 401, { detail: 'Authentication credentials were not provided.' })
    if (user.role !== 'worker') {
      return respond(config, 403, { detail: 'Only worker accounts can manage a professional profile.' })
    }
    const existing = profiles.get(user.username)

    if (method === 'GET') {
      return existing
        ? respond(config, 200, privateProfile(existing))
        : respond(config, 404, { detail: "You haven't created your professional profile yet." })
    }
    if (method === 'POST') {
      if (existing) return respond(config, 409, { detail: 'You already have a professional profile. Update it instead.' })
      const errors = profileErrors(body, { partial: false })
      if (Object.keys(errors).length) return respond(config, 400, errors)
      const profile = addProfile(user.username, {})
      applyProfile(profile, body)
      return respond(config, 201, privateProfile(profile))
    }
    if (method === 'PATCH' || method === 'PUT') {
      if (!existing) return respond(config, 404, { detail: "You haven't created your professional profile yet." })
      const errors = profileErrors(body, { partial: method === 'PATCH' })
      if (Object.keys(errors).length) return respond(config, 400, errors)
      return respond(config, 200, privateProfile(applyProfile(existing, body)))
    }
    return respond(config, 405, { detail: `Method "${method}" not allowed.` })
  }

  function addProfile(username, fields = {}) {
    profileCounter += 1
    const profile = {
      id: profileCounter,
      professional_name: `${username} Works`,
      headline: '',
      bio: '',
      years_of_experience: 0,
      availability_status: 'available',
      location: '',
      phone_number: '',
      profile_photo: null,
      created_at: stamp(),
      updated_at: stamp(),
      ...fields,
    }
    profiles.set(username, profile)
    return profile
  }

  async function adapter(config) {
    const method = config.method.toUpperCase()
    const url = config.url
    const isForm = typeof FormData !== 'undefined' && config.data instanceof FormData
    const body = isForm ? Object.fromEntries(config.data.entries()) : config.data ? JSON.parse(config.data) : {}
    const auth = config.headers?.get?.('Authorization') ?? config.headers?.Authorization
    state.calls.push({ method, url, body, auth })

    const wait = state.delays.get(url)
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait))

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

    const workers = url.match(/^\/workers\/(me|\d+)\/$/)
    if (workers) return handleWorkers(config, method, workers[1], body, auth)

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
    clearFailures: () => state.forcedFailures.clear(),
    delay: (url, ms) => state.delays.set(url, ms),
    addProfile,
    profiles,
    callsTo: (url) => state.calls.filter((c) => c.url === url),
  }
}
