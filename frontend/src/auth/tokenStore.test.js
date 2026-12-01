import { describe, expect, it } from 'vitest'

import {
  clearSession,
  getAccessToken,
  getRefreshToken,
  replaceRefreshToken,
  setAccessToken,
  setRefreshToken,
} from './tokenStore.js'

describe('tokenStore', () => {
  it('keeps the access token in memory only', () => {
    setAccessToken('access-1')
    expect(getAccessToken()).toBe('access-1')
    expect(JSON.stringify({ ...localStorage })).not.toContain('access-1')
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('access-1')
  })

  it('stores the refresh token in sessionStorage by default', () => {
    setRefreshToken('refresh-1')
    expect(sessionStorage.getItem('skillproof.refresh')).toBe('refresh-1')
    expect(localStorage.getItem('skillproof.refresh')).toBeNull()
    expect(getRefreshToken()).toBe('refresh-1')
  })

  it('stores the refresh token in localStorage only when remembered', () => {
    setRefreshToken('refresh-1', { remember: true })
    expect(localStorage.getItem('skillproof.refresh')).toBe('refresh-1')
    expect(sessionStorage.getItem('skillproof.refresh')).toBeNull()
  })

  it('moves the token when the remember choice changes', () => {
    setRefreshToken('refresh-1', { remember: true })
    setRefreshToken('refresh-2', { remember: false })
    expect(localStorage.getItem('skillproof.refresh')).toBeNull()
    expect(getRefreshToken()).toBe('refresh-2')
  })

  it('keeps a rotated refresh token in the same place as the old one', () => {
    setRefreshToken('refresh-1', { remember: true })
    replaceRefreshToken('refresh-2')
    expect(localStorage.getItem('skillproof.refresh')).toBe('refresh-2')
    expect(sessionStorage.getItem('skillproof.refresh')).toBeNull()
  })

  it('clears everything on clearSession', () => {
    setAccessToken('a')
    setRefreshToken('r', { remember: true })
    clearSession()
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
  })
})
