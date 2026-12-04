// Mirrors backend/workers/models.py (WorkerProfile.AvailabilityStatus) and the
// validation limits in workers/models.py and accounts/validators.py.
// The backend stays authoritative; these only give people instant feedback.

export const AVAILABILITY = Object.freeze({
  AVAILABLE: 'available',
  BUSY: 'busy',
  UNAVAILABLE: 'unavailable',
})

export const AVAILABILITY_OPTIONS = Object.freeze([
  { value: AVAILABILITY.AVAILABLE, label: 'Available', hint: 'Open to new work' },
  { value: AVAILABILITY.BUSY, label: 'Busy', hint: 'Working, with limited room for more' },
  { value: AVAILABILITY.UNAVAILABLE, label: 'Unavailable', hint: 'Not taking on new work right now' },
])

export const LIMITS = Object.freeze({
  professional_name: 100,
  headline: 150,
  bio: 2000,
  location: 100,
  years_max: 60,
  photo_mb: 2,
})

export const PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp'])
