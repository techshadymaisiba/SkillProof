import { describe, expect, it } from 'vitest'

import { parseApiError } from './errors.js'

const failure = (status, data) => ({ response: { status, data } })

describe('parseApiError', () => {
  it('maps DRF field errors to fields and adds a summary', () => {
    const result = parseApiError(failure(400, { username: ['A user with that username already exists.'] }))
    expect(result.fieldErrors).toEqual({ username: 'A user with that username already exists.' })
    expect(result.message).toBe('Please fix the highlighted fields.')
  })

  it('joins several messages for one field', () => {
    const result = parseApiError(failure(400, { password: ['Too short.', 'Too common.'] }))
    expect(result.fieldErrors.password).toBe('Too short. Too common.')
  })

  it('uses detail as the general message', () => {
    expect(parseApiError(failure(403, { detail: 'This account is not active.' })).message).toBe(
      'This account is not active.',
    )
  })

  it('lets callers override the 401 text', () => {
    const result = parseApiError(failure(401, { detail: 'No active account found' }), {
      unauthorized: 'Incorrect username or password.',
    })
    expect(result.message).toBe('Incorrect username or password.')
  })

  it('explains throttling in plain language', () => {
    expect(parseApiError(failure(429, { detail: 'Request was throttled.' })).message).toMatch(/too many attempts/i)
  })

  it('does not leak server errors', () => {
    const result = parseApiError(failure(500, '<html>Traceback…</html>'))
    expect(result.message).toMatch(/our side/i)
    expect(result.message).not.toMatch(/traceback/i)
  })

  it('explains an ended session on a 401 that has no custom text', () => {
    expect(parseApiError(failure(401, { detail: 'Authentication credentials were not provided.' })).message).toMatch(
      /session has ended/i,
    )
  })

  it('explains an oversized upload', () => {
    expect(parseApiError(failure(413, '')).message).toMatch(/too large/i)
  })

  it('handles a network failure', () => {
    expect(parseApiError({ message: 'Network Error' }).message).toMatch(/can't reach/i)
  })
})
