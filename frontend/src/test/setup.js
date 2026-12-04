import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'

import { clearSession } from '../auth/tokenStore.js'

beforeEach(() => {
  clearSession()
  localStorage.clear()
  sessionStorage.clear()
  window.scrollTo = () => {}
  Element.prototype.scrollIntoView = () => {}
  URL.createObjectURL = () => 'blob:preview'
  URL.revokeObjectURL = () => {}
})

afterEach(() => {
  cleanup()
})
