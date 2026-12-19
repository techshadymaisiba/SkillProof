// Mirrors backend/jobs (models, constants). The backend stays authoritative;
// these only give people quick feedback.
import { PHOTO_TYPES, todayISO } from '../portfolio/projectForm.js'

export const LIMITS = Object.freeze({ title: 120, description: 2000, location: 100, message: 1500, images: 5, photo_mb: 5, completion: 2000, reason: 1000, review: 1500 })

export { formatDate, todayISO } from '../portfolio/projectForm.js'

export const ACTIVE_STATUSES = ['open', 'pending']

export function formatAmount(value) {
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })
}

/** Budgets are optional and carry no currency: people agree that between themselves. */
export function budgetText(min, max) {
  const hasMin = min !== null && min !== undefined && min !== ''
  const hasMax = max !== null && max !== undefined && max !== ''
  if (hasMin && hasMax) return `${formatAmount(min)} – ${formatAmount(max)}`
  if (hasMin) return `From ${formatAmount(min)}`
  if (hasMax) return `Up to ${formatAmount(max)}`
  return 'Not stated'
}

export const daysText = (days) => (days ? `${days} ${days === 1 ? 'day' : 'days'}` : null)

export function formatStamp(iso) {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

const isBlank = (v) => v === '' || v === null || v === undefined
const tooLong = (max) => `Keep this to ${max} characters or fewer.`

function validateMoney(errors, field, value) {
  if (isBlank(value)) return
  const n = Number(value)
  if (Number.isNaN(n) || n < 0) errors[field] = 'Enter an amount of 0 or more.'
}

/** Errors for the request form (create and edit). `isNew` also checks the date is not in the past. */
export function validateRequest(values, { isNew = true } = {}) {
  const errors = {}
  if (!values.title.trim()) errors.title = 'Give the request a short title.'
  else if (values.title.length > LIMITS.title) errors.title = tooLong(LIMITS.title)
  if (!values.description.trim()) errors.description = 'Describe the work you need done.'
  else if (values.description.length > LIMITS.description) errors.description = tooLong(LIMITS.description)
  if (!values.location.trim()) errors.location = 'Say where the work is.'
  else if (values.location.length > LIMITS.location) errors.location = tooLong(LIMITS.location)
  if (isNew && !values.skill) errors.skill = 'Choose the skill you need.'
  if (values.preferred_date && values.preferred_date < todayISO()) errors.preferred_date = "The date can't be in the past."
  validateMoney(errors, 'budget_min', values.budget_min)
  validateMoney(errors, 'budget_max', values.budget_max)
  if (!errors.budget_min && !errors.budget_max && !isBlank(values.budget_min) && !isBlank(values.budget_max) && Number(values.budget_min) > Number(values.budget_max)) {
    errors.budget_max = 'The maximum cannot be below the minimum.'
  }
  return errors
}

export function validateResponse(values) {
  const errors = {}
  if (!values.message.trim()) errors.message = 'Write a short message to the customer.'
  else if (values.message.length > LIMITS.message) errors.message = tooLong(LIMITS.message)
  validateMoney(errors, 'proposed_price', values.proposed_price)
  if (!isBlank(values.estimated_completion_days)) {
    const n = Number(values.estimated_completion_days)
    if (!Number.isInteger(n) || n < 1 || n > 365) errors.estimated_completion_days = 'Enter a whole number of days from 1 to 365.'
  }
  return errors
}

/** Only fields the person filled in are sent: optional ones stay out of the request. */
export function requestPayload(values) {
  const payload = {
    title: values.title.trim(),
    description: values.description.trim(),
    location: values.location.trim(),
  }
  if (values.preferred_date) payload.preferred_date = values.preferred_date
  for (const field of ['budget_min', 'budget_max']) {
    if (!isBlank(values[field])) payload[field] = values[field]
  }
  return payload
}

/** Why a chosen photograph cannot be used, or null. */
export function photoProblem(file) {
  if (!PHOTO_TYPES.includes(file.type)) return `${file.name}: only JPG, PNG or WebP photographs can be used.`
  if (file.size > LIMITS.photo_mb * 1024 * 1024) return `${file.name}: each photograph must be ${LIMITS.photo_mb} MB or smaller.`
  return null
}

/** The worker's "I have finished" form. */
export function validateCompletion(values) {
  const errors = {}
  if (!values.description.trim()) errors.description = 'Describe the work you did.'
  else if (values.description.length > LIMITS.completion) errors.description = tooLong(LIMITS.completion)
  return errors
}

/** The customer's reason for saying work is not finished. */
export function validateRejection(reason) {
  if (!reason.trim()) return 'Tell the worker what is not finished.'
  if (reason.length > LIMITS.reason) return tooLong(LIMITS.reason)
  return null
}

/** The customer's review: a whole-number rating from 1 to 5 and a short written review. */
export function validateReview(values) {
  const errors = {}
  if (!Number.isInteger(values.rating) || values.rating < 1 || values.rating > 5) errors.rating = 'Choose a rating from 1 to 5.'
  if (!values.comment.trim()) errors.comment = 'Write a short review.'
  else if (values.comment.length > LIMITS.review) errors.comment = tooLong(LIMITS.review)
  return errors
}
