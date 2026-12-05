import { api, publicApi } from './client.js'

// Endpoints from backend/skills/urls.py (public catalogue) and backend/workers/urls.py
// (the signed-in worker's own skills).

/** GET /skills/categories/ -> [{ id, name, slug, description }] */
export const getCategories = () => publicApi.get('/skills/categories/').then((r) => r.data)

/** GET /skills/?category=<id> -> the skills of one category */
export const getSkills = (categoryId) =>
  publicApi.get('/skills/', { params: { category: categoryId } }).then((r) => r.data)

/** GET /workers/me/skills/ -> the worker's own skills */
export const getMySkills = () => api.get('/workers/me/skills/').then((r) => r.data)

/** POST /workers/me/skills/ with { skill, category, experience_years?, proficiency_level? } */
export const addMySkill = (payload) => api.post('/workers/me/skills/', payload).then((r) => r.data)

/** PATCH /workers/me/skills/<id>/ with { experience_years?, proficiency_level? } */
export const updateMySkill = (id, payload) =>
  api.patch(`/workers/me/skills/${id}/`, payload).then((r) => r.data)

/** DELETE /workers/me/skills/<id>/ */
export const removeMySkill = (id) => api.delete(`/workers/me/skills/${id}/`).then(() => id)
