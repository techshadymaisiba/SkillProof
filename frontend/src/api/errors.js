/**
 * Turn an Axios error into something a person can read.
 *
 * Returns { message, fieldErrors }:
 *  - message: general text for an alert (or null when field errors say it all)
 *  - fieldErrors: { fieldName: 'text' } from Django REST Framework validation errors
 *
 * Options: { unauthorized } overrides the text for a 401 (e.g. wrong password).
 */
export function parseApiError(error, { unauthorized, fallback } = {}) {
  const generic = fallback ?? 'Something went wrong. Please try again.'

  if (!error?.response) {
    if (error?.code === 'ECONNABORTED') {
      return { message: 'The server took too long to respond. Please try again.', fieldErrors: {} }
    }
    return {
      message: "We can't reach SkillProof right now. Check your connection and try again.",
      fieldErrors: {},
    }
  }

  const { status, data } = error.response

  if (status === 429) {
    return { message: 'Too many attempts. Please wait a minute and try again.', fieldErrors: {} }
  }
  if (status >= 500) {
    return { message: 'Something went wrong on our side. Please try again shortly.', fieldErrors: {} }
  }
  if (status === 401) {
    return {
      message: unauthorized ?? 'Your session has ended. Please log in again.',
      fieldErrors: {},
    }
  }
  if (status === 413) {
    return { message: 'That file is too large to upload. Choose a smaller one.', fieldErrors: {} }
  }

  if (data && typeof data === 'object') {
    const fieldErrors = {}
    let message = null
    for (const [key, value] of Object.entries(data)) {
      const text = Array.isArray(value) ? value.join(' ') : typeof value === 'string' ? value : null
      if (!text) continue
      if (key === 'detail' || key === 'non_field_errors') message = text
      else fieldErrors[key] = text
    }
    if (message === null && Object.keys(fieldErrors).length > 0) {
      message = 'Please fix the highlighted fields.'
    }
    return { message: message ?? generic, fieldErrors }
  }

  return { message: generic, fieldErrors: {} }
}
