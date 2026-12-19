import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { createFakeBackend } from '../test/fakeBackend.js'
import { renderApp, seedSession } from '../test/helpers.jsx'

let backend

beforeEach(() => {
  backend = createFakeBackend()
})

const writes = (method) => backend.callsTo('/workers/me/').filter((c) => c.method === method)
const png = (name = 'me.png') => new File(['pixels'], name, { type: 'image/png' })

const JUMA = {
  professional_name: 'Juma Electrical',
  headline: 'Certified electrical installation technician',
  bio: 'Ten years wiring homes.\nI also repair faulty fuse boards.',
  years_of_experience: 8,
  availability_status: 'busy',
  location: 'Eldoret',
  phone_number: '+254712345678',
}

function workerWithProfile(fields = JUMA) {
  seedSession(backend, { username: 'juma', role: 'worker' })
  return backend.addProfile('juma', fields)
}

describe('worker profile: onboarding', () => {
  it('invites a worker without a profile to build one', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    renderApp('/profile')

    expect(await screen.findByRole('heading', { level: 1, name: 'Build your professional profile' })).toBeInTheDocument()
    expect(screen.getByText(/customers decide who to trust/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Professional name')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Create profile' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'View public profile' })).not.toBeInTheDocument()
  })

  it('creates the profile from the form and moves to the edit view', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    const user = renderApp('/profile')

    await user.type(await screen.findByLabelText('Professional name'), 'Juma Electrical')
    await user.type(screen.getByLabelText('Headline'), 'Electrician')
    await user.type(screen.getByLabelText('About your work'), 'Ten years wiring homes.')
    await user.clear(screen.getByLabelText('Years of experience'))
    await user.type(screen.getByLabelText('Years of experience'), '10')
    await user.click(screen.getByRole('radio', { name: /^busy/i }))
    await user.type(screen.getByLabelText('Where you work'), 'Eldoret')
    await user.type(screen.getByLabelText('Phone number'), '+254 712 345 678')
    await user.click(screen.getByRole('button', { name: 'Create profile' }))

    expect(await screen.findByText(/your profile is created/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'My professional profile' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View public profile' })).toHaveAttribute('href', '/workers/1')

    expect(writes('POST')).toHaveLength(1)
    expect(writes('POST')[0].body).toMatchObject({
      professional_name: 'Juma Electrical',
      headline: 'Electrician',
      bio: 'Ten years wiring homes.',
      years_of_experience: '10',
      availability_status: 'busy',
      location: 'Eldoret',
      phone_number: '+254 712 345 678',
    })
  })

  it('does not call the server when the name is missing', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    const user = renderApp('/profile')
    await user.click(await screen.findByRole('button', { name: 'Create profile' }))

    expect(await screen.findByText('Enter the name customers know you by.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/fix the highlighted fields/i)
    expect(screen.getByLabelText('Professional name')).toHaveAttribute('aria-invalid', 'true')
    expect(writes('POST')).toHaveLength(0)
  })

  it('rejects impossible years of experience before sending', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    const user = renderApp('/profile')
    await user.type(await screen.findByLabelText('Professional name'), 'Juma')
    const years = screen.getByLabelText('Years of experience')

    await user.clear(years)
    await user.type(years, '-3')
    await user.click(screen.getByRole('button', { name: 'Create profile' }))
    expect(await screen.findByText(/whole number of years/i)).toBeInTheDocument()

    await user.clear(years)
    await user.type(years, '61')
    await user.click(screen.getByRole('button', { name: 'Create profile' }))
    expect(await screen.findByText('Enter a number from 0 to 60.')).toBeInTheDocument()
    expect(writes('POST')).toHaveLength(0)
  })

  it('shows the backend validation error next to the field', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    const user = renderApp('/profile')
    await user.type(await screen.findByLabelText('Professional name'), 'Juma')
    await user.type(screen.getByLabelText('Phone number'), 'call me maybe')
    await user.click(screen.getByRole('button', { name: 'Create profile' }))

    expect(await screen.findByText(/enter a valid phone number/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Phone number')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Create profile' })).toBeEnabled()
  })
})

describe('worker profile: editing', () => {
  it('loads the saved profile into the form', async () => {
    workerWithProfile()
    renderApp('/profile')

    expect(await screen.findByRole('heading', { level: 1, name: 'My professional profile' })).toBeInTheDocument()
    expect(screen.getByLabelText('Professional name')).toHaveValue('Juma Electrical')
    expect(screen.getByLabelText('Headline')).toHaveValue(JUMA.headline)
    expect(screen.getByLabelText('About your work')).toHaveValue(JUMA.bio)
    expect(screen.getByLabelText('Years of experience')).toHaveValue(8)
    expect(screen.getByLabelText('Where you work')).toHaveValue('Eldoret')
    expect(screen.getByLabelText('Phone number')).toHaveValue('+254712345678')
    expect(screen.getByRole('radio', { name: /^busy/i })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
  })

  it('sends only the fields that changed', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    const headline = await screen.findByLabelText('Headline')
    await user.clear(headline)
    await user.type(headline, 'Solar and electrical installer')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/your changes are saved/i)).toBeInTheDocument()
    expect(writes('PATCH')).toHaveLength(1)
    expect(writes('PATCH')[0].body).toEqual({ headline: 'Solar and electrical installer' })
    expect(screen.getByLabelText('Headline')).toHaveValue('Solar and electrical installer')
  })

  it('does not send anything when nothing changed', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    await user.click(await screen.findByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText(/no changes to save/i)).toBeInTheDocument()
    expect(writes('PATCH')).toHaveLength(0)
  })

  it('keeps account details apart from professional details', async () => {
    workerWithProfile()
    renderApp('/profile')
    const panel = (await screen.findByRole('heading', { name: 'Your account' })).closest('section')

    expect(within(panel).getByText('juma')).toBeInTheDocument()
    expect(within(panel).getByText('juma@example.com')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Go to your account' })).toHaveAttribute('href', '/account')
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument()
  })

  it('keeps the phone number out of the public view section', async () => {
    workerWithProfile()
    renderApp('/profile')
    expect(await screen.findByText(/your phone number stays private/i)).toBeInTheDocument()
    expect(screen.getByText(/only you/i)).toBeInTheDocument()
  })
})

describe('worker profile: photo', () => {
  it('previews a chosen photo and uploads it with the save', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    await user.upload(await screen.findByLabelText('Profile photo'), png('me.png'))

    expect(screen.getByRole('img', { name: 'Preview of your profile photo' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/your changes are saved/i)).toBeInTheDocument()
    const [call] = writes('PATCH')
    expect(call.body.profile_photo).toBeInstanceOf(File)
    expect(call.body.profile_photo.name).toBe('me.png')
    expect(Object.keys(call.body)).toEqual(['profile_photo'])
    expect(screen.getByRole('img', { name: 'Preview of your profile photo' })).toHaveAttribute(
      'src',
      expect.stringContaining('me.png'),
    )
  })

  it('shows an uploading state while the photo is being saved', async () => {
    workerWithProfile()
    backend.delay('/workers/me/', 150)
    const user = renderApp('/profile')
    await user.upload(await screen.findByLabelText('Profile photo'), png())
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    const busy = await screen.findByRole('button', { name: /uploading photo/i })
    expect(busy).toBeDisabled()
    await screen.findByText(/your changes are saved/i)
  })

  it('refuses a file that is not an image and shows no preview', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    const pdf = new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' })
    await user.upload(await screen.findByLabelText('Profile photo'), pdf)

    expect(await screen.findByText('Choose a JPG, PNG or WebP image.')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Preview of your profile photo' })).not.toBeInTheDocument()
    expect(writes('PATCH')).toHaveLength(0)
  })

  it('refuses a photo over 2 MB', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' })
    await user.upload(await screen.findByLabelText('Profile photo'), big)
    expect(await screen.findByText(/larger than 2 MB/i)).toBeInTheDocument()
  })

  it('shows the backend message when the server rejects the image', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    // Looks like a PNG to the browser, but the server inspects the bytes and refuses it.
    await user.upload(await screen.findByLabelText('Profile photo'), png('corrupt.png'))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/upload a valid image/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Profile photo')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent(/fix the highlighted fields/i)
    expect(screen.queryByText(/your changes are saved/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  })

  it('removes a saved photo', async () => {
    workerWithProfile({ ...JUMA, profile_photo: 'http://localhost/media/account_photos/old.png' })
    const user = renderApp('/profile')
    await user.click(await screen.findByRole('button', { name: 'Remove photo' }))
    expect(screen.queryByRole('img', { name: 'Preview of your profile photo' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/your changes are saved/i)).toBeInTheDocument()
    expect(writes('PATCH')[0].body).toEqual({ profile_photo: '' })
  })
})

describe('worker profile: loading and errors', () => {
  it('shows a loading state while the profile loads', async () => {
    workerWithProfile()
    backend.delay('/workers/me/', 200)
    renderApp('/profile')

    expect(await screen.findByText('Loading your profile…')).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(await screen.findByLabelText('Professional name')).toBeInTheDocument()
    expect(screen.queryByText('Loading your profile…')).not.toBeInTheDocument()
  })

  it('shows a readable error with a retry when the profile cannot be loaded', async () => {
    workerWithProfile()
    backend.failWith('/workers/me/', 'network')
    const user = renderApp('/profile')

    expect(await screen.findByRole('alert')).toHaveTextContent(/can't reach skillproof/i)
    backend.clearFailures()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByLabelText('Professional name')).toHaveValue('Juma Electrical')
  })

  it('explains a throttled or failed save without leaking details', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    const headline = await screen.findByLabelText('Headline')
    await user.type(headline, ' ')
    await user.type(headline, 'x')
    backend.failWith('/workers/me/', 'network')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/can't reach skillproof/i)
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  })
})

describe('worker profile: access', () => {
  it('keeps customers out of the editing page', async () => {
    seedSession(backend, { username: 'amina', role: 'customer' })
    renderApp('/profile')

    expect(await screen.findByText(/isn't available for your account/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Professional name')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /create profile|save changes/i })).not.toBeInTheDocument()
    expect(backend.callsTo('/workers/me/')).toHaveLength(0)
  })

  it('sends a signed-out visitor to login', async () => {
    renderApp('/profile')
    expect(await screen.findByRole('heading', { name: /log in to skillproof/i })).toBeInTheDocument()
  })

  it('shows My Profile in the worker navigation only', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    renderApp('/account')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'My Profile' })).toHaveAttribute('href', '/profile')
  })

  it('does not show My Profile to a customer', async () => {
    seedSession(backend, { username: 'amina', role: 'customer' })
    renderApp('/account')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    await screen.findByRole('heading', { level: 1, name: 'amina' })
    expect(within(nav).queryByRole('link', { name: 'My Profile' })).not.toBeInTheDocument()
  })
})

describe('account page for workers', () => {
  it('invites a worker without a profile to build one', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    renderApp('/account')
    expect(await screen.findByText("Your professional profile isn't ready yet.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Build my profile' })).toHaveAttribute('href', '/profile')
  })

  it('links a worker with a profile to editing and the public page', async () => {
    workerWithProfile()
    renderApp('/account')
    expect(await screen.findByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/profile')
    expect(screen.getByRole('link', { name: 'View public profile' })).toHaveAttribute('href', '/workers/1')
  })

  it('shows customers nothing about worker profiles', async () => {
    seedSession(backend, { username: 'amina', role: 'customer' })
    renderApp('/account')
    await screen.findByRole('heading', { level: 1, name: 'amina' })
    expect(screen.queryByText(/professional profile/i)).not.toBeInTheDocument()
    expect(backend.callsTo('/workers/me/')).toHaveLength(0)
  })
})

describe('public worker profile', () => {
  beforeEach(() => {
    backend.addUser({ username: 'juma', role: 'worker' })
    backend.addProfile('juma', JUMA)
  })

  it('shows a worker as a professional to a signed-out visitor', async () => {
    renderApp('/workers/1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Juma Electrical' })).toBeInTheDocument()
    expect(screen.getByText(JUMA.headline)).toBeInTheDocument()
    expect(screen.getAllByText('Eldoret').length).toBeGreaterThan(0)
    expect(screen.getAllByText('8 years').length).toBeGreaterThan(0)
    expect(screen.getByText(/ten years wiring homes/i)).toBeInTheDocument()
    // Availability is text as well as a coloured shape.
    expect(screen.getAllByText('Busy').length).toBeGreaterThan(0)
  })

  it('never shows private details, edit controls or invented reputation', async () => {
    renderApp('/workers/1')
    await screen.findByRole('heading', { level: 1, name: 'Juma Electrical' })

    expect(document.body).not.toHaveTextContent('+254712345678')
    expect(document.body).not.toHaveTextContent('juma@example.com')
    expect(screen.queryByRole('link', { name: /edit profile/i })).not.toBeInTheDocument()
    // An unreviewed worker shows no rating at all: no stars, no number, no badge.
    expect(await screen.findByText('No reviews yet.')).toBeInTheDocument()
    expect(screen.getByText('No ratings yet.')).toBeInTheDocument()
    expect(document.querySelector('.sp-stars')).toBeNull()
    expect(screen.queryByText(/verified badge|% /i)).not.toBeInTheDocument()
  })

  it('shows customers the public version without any editing', async () => {
    seedSession(backend, { username: 'amina', role: 'customer' })
    renderApp('/workers/1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Juma Electrical' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /edit profile/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/how customers see your profile/i)).not.toBeInTheDocument()
  })

  it('lets the owner jump back to editing', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    renderApp('/workers/1')
    expect(await screen.findByText(/this is how customers see your profile/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/profile')
  })

  it('does not offer another worker the edit link', async () => {
    seedSession(backend, { username: 'otieno', role: 'worker' })
    backend.addProfile('otieno', { professional_name: 'Otieno Plumbing' })
    renderApp('/workers/1')
    await screen.findByRole('heading', { level: 1, name: 'Juma Electrical' })
    await waitFor(() => expect(backend.callsTo('/workers/me/').length).toBeGreaterThan(0))
    expect(screen.queryByRole('link', { name: /edit profile/i })).not.toBeInTheDocument()
  })

  it('shows initials when there is no photo and the photo when there is one', async () => {
    renderApp('/workers/1')
    expect(await screen.findByRole('img', { name: /juma electrical, no profile photo yet/i })).toBeInTheDocument()
  })

  it('shows the photo with useful alt text', async () => {
    const { id } = backend.addProfile('juma', { ...JUMA, profile_photo: 'http://localhost/media/account_photos/juma.png' })
    renderApp(`/workers/${id}`)
    expect(await screen.findByRole('img', { name: 'Photo of Juma Electrical' })).toHaveAttribute(
      'src',
      'http://localhost/media/account_photos/juma.png',
    )
  })

  it('handles missing optional details gracefully', async () => {
    const { id } = backend.addProfile('juma', { professional_name: 'Juma', headline: '', bio: '', location: '' })
    renderApp(`/workers/${id}`)
    expect(await screen.findByRole('heading', { level: 1, name: 'Juma' })).toBeInTheDocument()
    expect(screen.getByText(/hasn't written about their work yet/i)).toBeInTheDocument()
    expect(screen.getByText('Not shared')).toBeInTheDocument()
    expect(screen.getByText('Under 1 year')).toBeInTheDocument()
  })

  it('keeps line breaks in the bio', async () => {
    renderApp('/workers/1')
    const bio = await screen.findByText(/ten years wiring homes/i)
    expect(bio.textContent).toContain('\n')
    expect(bio).toHaveClass('sp-bio')
  })

  it('says so when the profile does not exist', async () => {
    renderApp('/workers/999')
    expect(await screen.findByText("This profile isn't available")).toBeInTheDocument()
  })

  it('does not show the profile of a suspended account', async () => {
    backend.suspend('juma')
    renderApp('/workers/1')
    expect(await screen.findByText("This profile isn't available")).toBeInTheDocument()
  })

  it('shows a loading state', async () => {
    backend.delay('/workers/1/', 200)
    renderApp('/workers/1')
    expect(await screen.findByText('Loading profile…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Juma Electrical' })).toBeInTheDocument()
  })

  it('shows an error with a retry when the server cannot be reached', async () => {
    backend.failWith('/workers/1/', 'network')
    const user = renderApp('/workers/1')
    expect(await screen.findByRole('alert')).toHaveTextContent(/can't reach skillproof/i)
    backend.clearFailures()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Juma Electrical' })).toBeInTheDocument()
  })

  it('works even when a stale session token is stored', async () => {
    const { setRefreshToken } = await import('../auth/tokenStore.js')
    setRefreshToken('refresh.ghost')
    renderApp('/workers/1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Juma Electrical' })).toBeInTheDocument()
  })
})
