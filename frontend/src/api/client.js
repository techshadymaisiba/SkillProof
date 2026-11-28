import axios from 'axios'

// All backend requests go through this instance. In development Vite proxies
// /api to Django (see vite.config.js).
const api = axios.create({
  baseURL: '/api',
  timeout: 5000,
})

export default api
