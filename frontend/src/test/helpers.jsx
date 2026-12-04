import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import App from '../App.jsx'
import AuthProvider from '../auth/AuthProvider.jsx'
import { setRefreshToken } from '../auth/tokenStore.js'

/** Render the whole app at `path`. applyAccept is off so tests can pick any file, like the browser's "All files". */
export function renderApp(path = '/') {
  const user = userEvent.setup({ applyAccept: false })
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  )
  return user
}

/** Pretend the person logged in earlier: put a valid refresh token in storage. */
export function seedSession(backend, spec) {
  const tokens = backend.signInAs(spec)
  setRefreshToken(tokens.refresh)
  return tokens
}
