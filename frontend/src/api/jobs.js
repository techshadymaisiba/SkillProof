import { api } from './client.js'

// Endpoints from backend/jobs/urls.py, mounted at /api/jobs/.

// --- customer ---
export const getMyRequests = () => api.get('/jobs/my-requests/').then((r) => r.data)
export const createJob = (payload) => api.post('/jobs/', payload).then((r) => r.data)
export const updateJob = (id, payload) => api.patch(`/jobs/${id}/`, payload).then((r) => r.data)
export const cancelJob = (id) => api.post(`/jobs/${id}/cancel/`).then((r) => r.data)
export const getJobResponses = (id) => api.get(`/jobs/${id}/responses/`).then((r) => r.data)
/** -> { request, response } (the request as it is after the change) */
export const acceptResponse = (jobId, responseId) =>
  api.post(`/jobs/${jobId}/responses/${responseId}/accept/`).then((r) => r.data)
export const declineResponse = (jobId, responseId) =>
  api.post(`/jobs/${jobId}/responses/${responseId}/decline/`).then((r) => r.data)

/** Reference photographs go up one at a time as multipart/form-data. */
export function uploadJobImage(jobId, file) {
  const body = new FormData()
  body.append('image', file)
  return api
    .post(`/jobs/${jobId}/images/`, body, { headers: { 'Content-Type': 'multipart/form-data' } })
    .then((r) => r.data)
}

// --- worker ---
export const getAvailableJobs = () => api.get('/jobs/available/').then((r) => r.data)
export const getJobsSentToMe = () => api.get('/jobs/assigned-to-me/').then((r) => r.data)
export const getMyResponses = () => api.get('/jobs/my-responses/').then((r) => r.data)
export const respondToJob = (id, payload) => api.post(`/jobs/${id}/respond/`, payload).then((r) => r.data)
export const updateMyResponse = (id, payload) => api.patch(`/jobs/responses/${id}/`, payload).then((r) => r.data)
export const withdrawMyResponse = (id) => api.post(`/jobs/responses/${id}/withdraw/`).then((r) => r.data)

// --- both: the backend decides what each role may see ---
export const getJob = (id) => api.get(`/jobs/${id}/`).then((r) => r.data)

// --- completion and reviews (Phase 11) ---
/** Worker submits finished work: multipart with a description and up to five photographs. -> the submission */
export function submitCompletion(jobId, { description, files = [] }) {
  const body = new FormData()
  body.append('description', description)
  for (const file of files) body.append('images', file)
  return api
    .post(`/jobs/${jobId}/completion/`, body, { headers: { 'Content-Type': 'multipart/form-data' } })
    .then((r) => r.data)
}
/** Customer confirms / rejects the submission. Both return the customer's request as it is afterwards. */
export const confirmCompletion = (jobId) => api.post(`/jobs/${jobId}/completion/confirm/`).then((r) => r.data)
export const rejectCompletion = (jobId, reason) =>
  api.post(`/jobs/${jobId}/completion/reject/`, { reason }).then((r) => r.data)
/** Customer reviews a completed job (rating 1-5 and a comment), or edits their review. */
export const createReview = (jobId, payload) => api.post(`/jobs/${jobId}/review/`, payload).then((r) => r.data)
export const updateReview = (jobId, payload) => api.patch(`/jobs/${jobId}/review/`, payload).then((r) => r.data)
