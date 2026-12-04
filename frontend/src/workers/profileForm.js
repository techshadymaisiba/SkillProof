import { AVAILABILITY, LIMITS, PHOTO_TYPES } from './constants.js'

export const FIELDS = [
  'professional_name',
  'headline',
  'bio',
  'years_of_experience',
  'availability_status',
  'location',
  'phone_number',
]

/** Form values (all strings) from a saved profile, or sensible starting values. */
export function initialValues(profile) {
  return {
    professional_name: profile?.professional_name ?? '',
    headline: profile?.headline ?? '',
    bio: profile?.bio ?? '',
    years_of_experience: profile ? String(profile.years_of_experience) : '0',
    availability_status: profile?.availability_status ?? AVAILABILITY.AVAILABLE,
    location: profile?.location ?? '',
    phone_number: profile?.phone_number ?? '',
  }
}

/** Quick checks that save a round trip. Anything else is decided by the backend. */
export function validateProfile(values, photoFile) {
  const errors = {}
  const tooLong = (max) => `Keep this to ${max} characters or fewer.`

  const name = values.professional_name.trim()
  if (!name) errors.professional_name = 'Enter the name customers know you by.'
  else if (name.length > LIMITS.professional_name) errors.professional_name = tooLong(LIMITS.professional_name)

  if (values.headline.trim().length > LIMITS.headline) errors.headline = tooLong(LIMITS.headline)
  if (values.bio.trim().length > LIMITS.bio) errors.bio = tooLong(LIMITS.bio)
  if (values.location.trim().length > LIMITS.location) errors.location = tooLong(LIMITS.location)

  const years = values.years_of_experience.trim()
  if (!/^\d+$/.test(years)) {
    errors.years_of_experience = 'Enter a whole number of years (0 or more).'
  } else if (Number(years) > LIMITS.years_max) {
    errors.years_of_experience = `Enter a number from 0 to ${LIMITS.years_max}.`
  }

  const photoError = validatePhoto(photoFile)
  if (photoError) errors.profile_photo = photoError

  return errors
}

export function validatePhoto(file) {
  if (!file) return null
  if (!PHOTO_TYPES.includes(file.type)) return 'Choose a JPG, PNG or WebP image.'
  if (file.size > LIMITS.photo_mb * 1024 * 1024) {
    return `That photo is larger than ${LIMITS.photo_mb} MB. Choose a smaller one.`
  }
  return null
}

/**
 * The request body. Creating sends everything; editing sends only what changed
 * (so PATCH never overwrites fields the person did not touch).
 * Returns null when there is nothing to send.
 */
export function buildPayload(values, profile, { photoFile, removePhoto }) {
  const saved = initialValues(profile)
  const body = new FormData()
  let changed = false

  for (const field of FIELDS) {
    const value = values[field].trim()
    if (!profile || value !== saved[field].trim()) {
      body.append(field, value)
      changed = true
    }
  }
  if (photoFile) {
    body.append('profile_photo', photoFile)
    changed = true
  } else if (removePhoto && profile?.profile_photo) {
    body.append('profile_photo', '') // an empty value asks the backend to clear the photo
    changed = true
  }
  return changed ? body : null
}

export function formatExperience(years) {
  if (years === 0) return 'Under 1 year'
  return `${years} ${years === 1 ? 'year' : 'years'}`
}
