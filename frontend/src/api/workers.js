import { api, publicApi } from './client.js'

// Endpoints defined in backend/workers/urls.py, mounted at /api/workers/.
// Profiles are sent as multipart/form-data so a photo can travel with the text fields
// (the backend also accepts JSON when there is no photo).

const multipart = { headers: { 'Content-Type': 'multipart/form-data' } }

/** GET /workers/me/ -> the signed-in worker's profile (404 until they create it). */
export const getMyProfile = () => api.get('/workers/me/').then((r) => r.data)

/** POST /workers/me/ -> 201 with the new profile. */
export const createMyProfile = (formData) =>
  api.post('/workers/me/', formData, multipart).then((r) => r.data)

/** PATCH /workers/me/ -> the updated profile. Send only the fields that changed. */
export const updateMyProfile = (formData) =>
  api.patch('/workers/me/', formData, multipart).then((r) => r.data)

/** GET /workers/:id/ -> a worker's public profile. Needs no sign-in. */
export const getPublicProfile = (id) =>
  publicApi.get(`/workers/${encodeURIComponent(id)}/`).then((r) => r.data)

/**
 * GET /workers/ -> the public directory { count, next, previous, results }. Needs no sign-in.
 * params: q, location, availability, category, skill, sort ('newest' | 'rating'), page
 */
export const getDirectory = (params = {}) =>
  publicApi.get('/workers/', { params }).then((r) => r.data)

/** GET /workers/:id/reviews/ -> a worker's public reviews, newest first (paginated). */
export const getWorkerReviews = (id, page = 1) =>
  publicApi.get(`/workers/${encodeURIComponent(id)}/reviews/`, { params: { page } }).then((r) => r.data)
