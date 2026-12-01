import { api, publicApi } from './client.js'

// Endpoints defined in backend/accounts/urls.py, mounted at /api/auth/.

/** POST /auth/register/ -> 201 with the new user. Does not log the user in. */
export const registerRequest = ({ username, email, password, role }) =>
  publicApi.post('/auth/register/', { username, email, password, role }).then((r) => r.data)

/** POST /auth/login/ -> { access, refresh } */
export const loginRequest = ({ username, password }) =>
  publicApi.post('/auth/login/', { username, password }).then((r) => r.data)

/** GET /auth/me/ -> the current user's basic account information */
export const fetchCurrentUser = () => api.get('/auth/me/').then((r) => r.data)
