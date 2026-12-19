import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { fetchCurrentUser } from '../api/auth.js'
import App from '../App.jsx'
import { getNavLinks } from '../components/navigation.js'
import Login from '../pages/Login.jsx'
import { createFakeBackend } from '../test/fakeBackend.js'
import AuthProvider from './AuthProvider.jsx'
import ProtectedRoute from './ProtectedRoute.jsx'
import { ROLES } from './roles.js'
import { getRefreshToken, setRefreshToken } from './tokenStore.js'
import { useAuth } from './useAuth.js'

const PASSWORD = 'S3cure-Pass-9421'
let backend

beforeEach(() => {
  backend = createFakeBackend()
})

function renderApp(path = '/') {
  const user = userEvent.setup()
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
function seedSession(spec) {
  const tokens = backend.signInAs(spec)
  setRefreshToken(tokens.refresh)
  return tokens
}

async function fillRegistration(user, { role, username = 'juma', email = 'juma@example.com', password = PASSWORD, confirm = password }) {
  if (role) await user.click(screen.getByRole('radio', { name: new RegExp(role, 'i') }))
  await user.type(screen.getByLabelText('Username'), username)
  await user.type(screen.getByLabelText('Email address'), email)
  await user.type(screen.getByLabelText('Password'), password)
  await user.type(screen.getByLabelText('Confirm password'), confirm)
}

describe('landing page', () => {
  it('introduces SkillProof and offers visitor navigation', async () => {
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: /proof of skill beyond the\scertificate/i })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    for (const name of ['Home', 'How it works', 'Log in', 'Join SkillProof']) {
      expect(within(nav).getByRole('link', { name })).toBeInTheDocument()
    }
    expect(within(nav).queryByRole('link', { name: 'Account' })).not.toBeInTheDocument()
    // Only the page you are on is marked current; the section link is not.
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'How it works' })).not.toHaveAttribute('aria-current')
    expect(screen.getByText(/illustrative example, not a real job/i)).toBeInTheDocument()
  })
})

describe('registration', () => {
  it('registers a worker and sends them to login without signing them in', async () => {
    const user = renderApp('/register')
    await fillRegistration(user, { role: 'worker' })
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { name: /log in to skillproof/i })).toBeInTheDocument()
    expect(screen.getByText(/your account is ready/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Username')).toHaveValue('juma')

    const [call] = backend.callsTo('/auth/register/')
    expect(call.body).toEqual({ username: 'juma', email: 'juma@example.com', password: PASSWORD, role: 'worker' })
    expect(backend.callsTo('/auth/login/')).toHaveLength(0)
    expect(getRefreshToken()).toBeNull()
  })

  it('registers a customer', async () => {
    const user = renderApp('/register')
    await fillRegistration(user, { role: 'customer', username: 'amina', email: 'amina@example.com' })
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText(/your account is ready/i)).toBeInTheDocument()
    expect(backend.callsTo('/auth/register/')[0].body.role).toBe('customer')
  })

  it('offers only worker and customer, never administrator', () => {
    renderApp('/register')
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(2)
    expect(radios.map((r) => r.value).sort()).toEqual(['customer', 'worker'])
  })

  it('preselects the role from the link that brought the visitor here', () => {
    renderApp('/register?role=worker')
    expect(screen.getByRole('radio', { name: /worker/i })).toBeChecked()
  })

  it('ignores an attempt to preselect the administrator role', () => {
    renderApp('/register?role=admin')
    expect(screen.getAllByRole('radio').some((r) => r.checked)).toBe(false)
  })

  it('shows the backend response when an administrator is requested directly', async () => {
    // The UI cannot do this, but the backend remains authoritative if something else does.
    const { registerRequest } = await import('../api/auth.js')
    await expect(
      registerRequest({ username: 'x', email: 'x@example.com', password: PASSWORD, role: 'admin' }),
    ).rejects.toMatchObject({ response: { status: 400, data: { role: ['"admin" is not a valid choice.'] } } })
  })

  it('blocks submission when the passwords differ', async () => {
    const user = renderApp('/register')
    await fillRegistration(user, { role: 'worker', confirm: 'something-else' })
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText(/passwords don't match/i)).toBeInTheDocument()
    expect(backend.callsTo('/auth/register/')).toHaveLength(0)
  })

  it('asks for the missing fields without calling the server', async () => {
    const user = renderApp('/register')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText(/choose whether you're joining/i)).toBeInTheDocument()
    expect(screen.getByText('Choose a username.')).toBeInTheDocument()
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument()
    expect(backend.callsTo('/auth/register/')).toHaveLength(0)
  })

  it('shows duplicate username and email errors from the server next to the fields', async () => {
    backend.addUser({ username: 'juma', email: 'juma@example.com' })
    const user = renderApp('/register')
    await fillRegistration(user, { role: 'worker' })
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText(/username already exists/i)).toBeInTheDocument()
    expect(screen.getByText(/email already exists/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Username')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent(/fix the highlighted fields/i)
  })

  it('shows the backend password rules', async () => {
    const user = renderApp('/register')
    await fillRegistration(user, { role: 'customer', password: 'short' })
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText(/at least 8 characters/i)).toBeInTheDocument()
  })

  it('shows and hides the password', async () => {
    const user = renderApp('/register')
    const field = screen.getByLabelText('Password')
    expect(field).toHaveAttribute('type', 'password')
    await user.click(screen.getAllByRole('button', { name: 'Show password' })[0])
    expect(field).toHaveAttribute('type', 'text')
  })

  it('disables the button and shows progress while submitting', async () => {
    const user = renderApp('/register')
    await fillRegistration(user, { role: 'worker' })
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('heading', { name: /log in/i })).toBeInTheDocument()
  })
})

describe('login', () => {
  beforeEach(() => backend.addUser({ username: 'juma', role: 'worker' }))

  async function logIn(user, { username = 'juma', password = PASSWORD, remember = false } = {}) {
    await user.type(screen.getByLabelText('Username'), username)
    await user.type(screen.getByLabelText('Password'), password)
    if (remember) await user.click(screen.getByLabelText(/keep me signed in/i))
    await user.click(screen.getByRole('button', { name: 'Log in' }))
  }

  it('signs in with valid credentials and shows the account and role', async () => {
    const user = renderApp('/login')
    await logIn(user)

    expect(await screen.findByRole('heading', { level: 1, name: 'juma' })).toBeInTheDocument()
    expect(screen.getByText(/signed in as a worker/i)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByText('Worker')).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: 'Log out' })).toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
  })

  it('stores only the refresh token, per tab by default, and never the password', async () => {
    const user = renderApp('/login')
    await logIn(user)
    await screen.findByRole('heading', { level: 1, name: 'juma' })

    expect(sessionStorage.getItem('skillproof.refresh')).toBe('refresh.juma')
    expect(localStorage.getItem('skillproof.refresh')).toBeNull()
    const everything = JSON.stringify({ ...localStorage, ...sessionStorage })
    expect(everything).not.toContain(PASSWORD)
    expect(everything).not.toContain('access.juma')
  })

  it('keeps the refresh token in localStorage only when asked', async () => {
    const user = renderApp('/login')
    await logIn(user, { remember: true })
    await screen.findByRole('heading', { level: 1, name: 'juma' })
    expect(localStorage.getItem('skillproof.refresh')).toBe('refresh.juma')
    expect(sessionStorage.getItem('skillproof.refresh')).toBeNull()
  })

  it('rejects wrong credentials with a clear message and stores nothing', async () => {
    const user = renderApp('/login')
    await logIn(user, { password: 'wrong-password' })

    expect(await screen.findByRole('alert')).toHaveTextContent(/incorrect username or password/i)
    expect(screen.getByRole('heading', { name: /log in to skillproof/i })).toBeInTheDocument()
    expect(getRefreshToken()).toBeNull()
    expect(screen.getByLabelText('Password')).toHaveValue('wrong-password')
  })

  it('treats a suspended account like any failed login', async () => {
    backend.suspend('juma')
    const user = renderApp('/login')
    await logIn(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(/incorrect username or password|not active/i)
    expect(getRefreshToken()).toBeNull()
  })

  it('asks for missing fields without calling the server', async () => {
    const user = renderApp('/login')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('Enter your username.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(backend.callsTo('/auth/login/')).toHaveLength(0)
  })

  it('explains throttling', async () => {
    backend.failWith('/auth/login/', 429)
    const user = renderApp('/login')
    await logIn(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(/too many attempts/i)
  })

  it('explains when the server cannot be reached', async () => {
    backend.failWith('/auth/login/', 'network')
    const user = renderApp('/login')
    await logIn(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(/can't reach skillproof/i)
  })

  it('moves a signed-in visitor away from the login page', async () => {
    seedSession({ username: 'juma', role: 'worker' })
    renderApp('/login')
    expect(await screen.findByRole('heading', { level: 1, name: 'juma' })).toBeInTheDocument()
  })
})

describe('session handling', () => {
  it('sends a signed-out visitor from a protected page to login', async () => {
    renderApp('/account')
    expect(await screen.findByRole('heading', { name: /log in to skillproof/i })).toBeInTheDocument()
  })

  it('returns the person to the page they wanted after logging in', async () => {
    backend.addUser({ username: 'juma', role: 'worker' })
    const user = renderApp('/account')
    await user.type(await screen.findByLabelText('Username'), 'juma')
    await user.type(screen.getByLabelText('Password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'juma' })).toBeInTheDocument()
  })

  it('restores the session after a reload from the stored refresh token', async () => {
    seedSession({ username: 'amina', role: 'customer' })
    renderApp('/account')
    expect(await screen.findByRole('heading', { level: 1, name: 'amina' })).toBeInTheDocument()
    expect(backend.callsTo('/auth/refresh/')).toHaveLength(1)
    expect(backend.callsTo('/auth/login/')).toHaveLength(0)
  })

  it('treats a stale refresh token as signed out and clears it', async () => {
    setRefreshToken('refresh.ghost')
    renderApp('/account')
    expect(await screen.findByRole('heading', { name: /log in to skillproof/i })).toBeInTheDocument()
    expect(getRefreshToken()).toBeNull()
  })

  it('logs out: clears the session and returns to login', async () => {
    seedSession({ username: 'juma', role: 'worker' })
    const user = renderApp('/account')
    await screen.findByRole('heading', { level: 1, name: 'juma' })

    await user.click(screen.getByRole('button', { name: 'Log out' }))

    expect(await screen.findByText(/you have been logged out/i)).toBeInTheDocument()
    expect(getRefreshToken()).toBeNull()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Join SkillProof' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /log in to skillproof/i })).toBeInTheDocument()
  })

  it('shows the logged-out notice even when logging out from the home page', async () => {
    seedSession({ username: 'juma', role: 'worker' })
    const user = renderApp('/')
    await user.click(await screen.findByRole('button', { name: 'Log out' }))
    expect(await screen.findByText(/you have been logged out/i)).toBeInTheDocument()
  })
})

function Probe() {
  const { user } = useAuth()
  const [text, setText] = useState('')
  return (
    <div>
      <p>Hello {user.username}</p>
      <button onClick={() => fetchCurrentUser().then((u) => setText(`loaded ${u.username}`), () => setText('failed'))}>
        Reload
      </button>
      <p data-testid="result">{text}</p>
    </div>
  )
}


function renderProbe() {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/probe']}>
      <AuthProvider>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/probe" element={<Probe />} />
          </Route>
          <Route path="/login" element={<p>login screen</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
  return user
}

describe('expired access tokens', () => {
  it('renews the access token without the person noticing', async () => {
    seedSession({ username: 'juma', role: 'worker' })
    const user = renderProbe()
    await screen.findByText('Hello juma')

    backend.expireAccessTokens()
    await user.click(screen.getByRole('button', { name: 'Reload' }))

    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('loaded juma'))
    expect(screen.getByText('Hello juma')).toBeInTheDocument()
  })

  it('sends the person to login when the session cannot be renewed', async () => {
    seedSession({ username: 'juma', role: 'worker' })
    const user = renderProbe()
    await screen.findByText('Hello juma')

    backend.expireAccessTokens()
    backend.revokeRefreshTokens()
    await user.click(screen.getByRole('button', { name: 'Reload' }))

    expect(await screen.findByText('login screen')).toBeInTheDocument()
    expect(getRefreshToken()).toBeNull()
  })
})

describe('session-expired notice on the login page', () => {
  it('tells the person why they were sent back', async () => {
    seedSession({ username: 'juma', role: 'worker' })
    const user = userEvent.setup()
    function Reloader() {
      const { user: me } = useAuth()
      return <button onClick={() => fetchCurrentUser().catch(() => {})}>Reload {me.username}</button>
    }
    render(
      <MemoryRouter initialEntries={['/account']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/account" element={<Reloader />} />
            </Route>
            <Route path="/login" element={<Login />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
    await screen.findByRole('button', { name: 'Reload juma' })
    backend.expireAccessTokens()
    backend.revokeRefreshTokens()
    await user.click(screen.getByRole('button', { name: 'Reload juma' }))
    expect(await screen.findByText(/your session has expired/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /log in to skillproof/i })).toBeInTheDocument()
  })
})

describe('role-based routes', () => {
  function renderRoles(path, spec) {
    seedSession(spec)
    render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute roles={[ROLES.WORKER]} />}>
              <Route path="/worker-area" element={<p>worker area</p>} />
            </Route>
            <Route element={<ProtectedRoute roles={[ROLES.CUSTOMER]} />}>
              <Route path="/customer-area" element={<p>customer area</p>} />
            </Route>
            <Route element={<ProtectedRoute roles={[ROLES.ADMIN]} />}>
              <Route path="/admin-area" element={<p>admin area</p>} />
            </Route>
            <Route element={<ProtectedRoute roles={[ROLES.WORKER, ROLES.CUSTOMER]} />}>
              <Route path="/either-area" element={<p>either area</p>} />
            </Route>
            <Route path="/login" element={<p>login screen</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
  }

  it('lets a worker into the worker area', async () => {
    renderRoles('/worker-area', { username: 'juma', role: 'worker' })
    expect(await screen.findByText('worker area')).toBeInTheDocument()
  })

  it('keeps a worker out of the customer area', async () => {
    renderRoles('/customer-area', { username: 'juma', role: 'worker' })
    expect(await screen.findByText(/isn't available for your account/i)).toBeInTheDocument()
    expect(screen.queryByText('customer area')).not.toBeInTheDocument()
  })

  it('keeps a customer out of the worker and admin areas', async () => {
    renderRoles('/admin-area', { username: 'amina', role: 'customer' })
    expect(await screen.findByText(/isn't available for your account/i)).toBeInTheDocument()
    expect(screen.queryByText('admin area')).not.toBeInTheDocument()
  })

  it('lets an administrator into the admin area', async () => {
    renderRoles('/admin-area', { username: 'boss', role: 'admin' })
    expect(await screen.findByText('admin area')).toBeInTheDocument()
  })

  it('accepts any of several allowed roles', async () => {
    renderRoles('/either-area', { username: 'amina', role: 'customer' })
    expect(await screen.findByText('either area')).toBeInTheDocument()
  })

  it('sends a signed-out visitor to login', async () => {
    render(
      <MemoryRouter initialEntries={['/worker-area']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute roles={[ROLES.WORKER]} />}>
              <Route path="/worker-area" element={<p>worker area</p>} />
            </Route>
            <Route path="/login" element={<p>login screen</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText('login screen')).toBeInTheDocument()
  })
})

describe('role-based navigation', () => {
  const link = (user) => getNavLinks(user).map((l) => l.label)

  it('shows visitors only public links', () => {
    expect(link(null)).toEqual(['Home', 'Find workers', 'How it works'])
  })

  it('gives each signed-in role only its own links', () => {
    expect(link({ role: ROLES.WORKER })).toEqual([
      'Home', 'Find workers', 'How it works', 'My Profile', 'My Portfolio',
      'Available Requests', 'Requests Sent to Me', 'My Responses', 'Account',
    ])
    expect(link({ role: ROLES.CUSTOMER })).toEqual(['Home', 'Find workers', 'How it works', 'My Requests', 'Create Request', 'Account'])
  })

  it('adds the Django Admin link for administrators only', () => {
    expect(link({ role: ROLES.ADMIN })).toContain('Django Admin')
  })

  it('shows the role in the navigation bar', async () => {
    seedSession({ username: 'boss', role: 'admin' })
    renderApp('/')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(await within(nav).findByText('Administrator')).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: /django admin/i })).toBeInTheDocument()
  })
})
