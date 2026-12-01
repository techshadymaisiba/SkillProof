import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getAccessToken, getRefreshToken, setAccessToken, setRefreshToken } from '../auth/tokenStore.js'
import { createFakeBackend } from '../test/fakeBackend.js'
import { api, publicApi, setSessionExpiredHandler } from './client.js'

let backend
let expired

beforeEach(() => {
  backend = createFakeBackend()
  expired = vi.fn()
  setSessionExpiredHandler(expired)
})

function signIn() {
  const tokens = backend.signInAs({ username: 'juma', role: 'worker' })
  setAccessToken(tokens.access)
  setRefreshToken(tokens.refresh)
  return tokens
}

describe('api client', () => {
  it('sends the access token as a Bearer header', async () => {
    const tokens = signIn()
    await api.get('/auth/me/')
    expect(backend.callsTo('/auth/me/')[0].auth).toBe(`Bearer ${tokens.access}`)
  })

  it('does not send an Authorization header when signed out', async () => {
    await publicApi.post('/auth/login/', { username: 'nobody', password: 'x' }).catch(() => {})
    expect(backend.callsTo('/auth/login/')[0].auth).toBeUndefined()
  })

  it('refreshes an expired access token once and retries the request', async () => {
    const tokens = signIn()
    backend.expireAccessTokens()

    const response = await api.get('/auth/me/')

    expect(response.data.username).toBe('juma')
    expect(backend.callsTo('/auth/refresh/')).toHaveLength(1)
    expect(backend.callsTo('/auth/refresh/')[0].body).toEqual({ refresh: tokens.refresh })
    expect(backend.callsTo('/auth/me/')).toHaveLength(2)
    expect(getAccessToken()).not.toBe(tokens.access)
    expect(expired).not.toHaveBeenCalled()
  })

  it('shares one refresh between simultaneous 401s', async () => {
    signIn()
    backend.expireAccessTokens()

    const results = await Promise.all([api.get('/auth/me/'), api.get('/auth/me/'), api.get('/auth/me/')])

    expect(results.every((r) => r.data.username === 'juma')).toBe(true)
    expect(backend.callsTo('/auth/refresh/')).toHaveLength(1)
  })

  it('ends the session when the refresh token is rejected, without looping', async () => {
    signIn()
    backend.expireAccessTokens()
    backend.revokeRefreshTokens()

    await expect(api.get('/auth/me/')).rejects.toMatchObject({ response: { status: 401 } })

    expect(backend.callsTo('/auth/refresh/')).toHaveLength(1)
    expect(backend.callsTo('/auth/me/')).toHaveLength(1)
    expect(expired).toHaveBeenCalledTimes(1)
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
  })

  it('keeps the session when the refresh fails only because of the network', async () => {
    signIn()
    backend.expireAccessTokens()
    backend.failWith('/auth/refresh/', 'network')

    await expect(api.get('/auth/me/')).rejects.toBeTruthy()

    expect(expired).not.toHaveBeenCalled()
    expect(getRefreshToken()).not.toBeNull()
  })

  it('does not try to refresh when there is no session', async () => {
    await expect(api.get('/auth/me/')).rejects.toMatchObject({ response: { status: 401 } })
    expect(backend.callsTo('/auth/refresh/')).toHaveLength(0)
    expect(expired).not.toHaveBeenCalled()
  })

  it('never refreshes because a login attempt failed', async () => {
    signIn()
    await expect(publicApi.post('/auth/login/', { username: 'juma', password: 'wrong' })).rejects.toBeTruthy()
    expect(backend.callsTo('/auth/refresh/')).toHaveLength(0)
  })
})
