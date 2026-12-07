import { api, publicApi } from './client.js'

// Endpoints from backend/portfolio/urls.py.

// --- the signed-in worker's own portfolio ---
export const getMyProjects = () => api.get('/workers/me/portfolio/').then((r) => r.data)
export const getMyProject = (id) => api.get(`/workers/me/portfolio/${id}/`).then((r) => r.data)
export const createMyProject = (payload) => api.post('/workers/me/portfolio/', payload).then((r) => r.data)
export const updateMyProject = (id, payload) => api.patch(`/workers/me/portfolio/${id}/`, payload).then((r) => r.data)
export const deleteMyProject = (id) => api.delete(`/workers/me/portfolio/${id}/`).then(() => id)

/** Photographs go up one at a time as multipart/form-data (never as JSON). */
export function uploadProjectImage(projectId, file, caption, onProgress) {
  const body = new FormData()
  body.append('image', file)
  if (caption) body.append('caption', caption)
  return api
    .post(`/workers/me/portfolio/${projectId}/images/`, body, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress,
    })
    .then((r) => r.data)
}
export const updateProjectImage = (projectId, imageId, payload) =>
  api.patch(`/workers/me/portfolio/${projectId}/images/${imageId}/`, payload).then((r) => r.data)
export const deleteProjectImage = (projectId, imageId) =>
  api.delete(`/workers/me/portfolio/${projectId}/images/${imageId}/`).then(() => imageId)

/**
 * A private project's photographs cannot be loaded by an <img> tag (it cannot send the
 * access token), so the owner's screens fetch the bytes with the token and show a local copy.
 */
export const fetchImageBlob = (url) => api.get(url, { responseType: 'blob' }).then((r) => r.data)

// --- public, read-only ---
export const getWorkerPortfolio = (workerId) =>
  publicApi.get(`/workers/${encodeURIComponent(workerId)}/portfolio/`).then((r) => r.data)
export const getPublicProject = (id) => publicApi.get(`/portfolio/${encodeURIComponent(id)}/`).then((r) => r.data)
