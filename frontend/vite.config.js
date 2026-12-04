import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// In development, requests to /api are forwarded to the Django server, so the
// frontend needs no CORS setup. /admin and /static are forwarded too so the
// Django Admin link works, and /media so uploaded profile photos load on the same origin.
const DJANGO = 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': DJANGO,
      '/admin': DJANGO,
      '/static': DJANGO,
      '/media': DJANGO,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    css: false,
  },
})
