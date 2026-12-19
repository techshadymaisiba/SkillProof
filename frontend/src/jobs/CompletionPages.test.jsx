import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { createFakeBackend } from '../test/fakeBackend.js'
import { installFakeJobs } from '../test/fakeJobs.js'
import { renderApp, seedSession } from '../test/helpers.jsx'

let backend
let fake

beforeEach(() => {
  backend = createFakeBackend()
  fake = installFakeJobs(backend)
})

const calls = (method, url) => backend.state.calls.filter((c) => c.method === method && c.url === url)

/** An accepted job between customer "amina" and worker "juma". `as` picks who is signed in. */
function setup({ as, status = 'accepted', ...fields } = {}) {
  if (as === 'customer') seedSession(backend, { username: 'amina', role: 'customer' })
  else backend.addUser({ username: 'amina', role: 'customer' })
  if (as === 'worker') seedSession(backend, { username: 'juma', role: 'worker' })
  else backend.addUser({ username: 'juma', role: 'worker' })
  const profile = backend.addProfile('juma', { professional_name: 'Juma Electrical' })
  backend.addWorkerSkill('juma', 'Wiring and rewiring')
  const job = fake.addJob('amina', { title: 'Rewire kitchen', status, assignedTo: 'juma', ...fields })
  fake.addResponse(job, 'juma', { status: 'accepted' })
  return { job, profile }
}

const submitted = (description = 'Replaced the old sockets.') => ({ id: 1, description, status: 'submitted', submitted_at: '2026-12-09T10:00:00Z' })

describe('worker: submitting finished work', () => {
  it('lets the assigned worker submit, then waits for the customer', async () => {
    const { job } = setup({ as: 'worker' })
    const user = renderApp(`/requests/${job.id}`)

    expect(await screen.findByRole('heading', { name: 'Delivering this job' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('What did you do?'), 'Replaced the old sockets.')
    await user.click(screen.getByRole('button', { name: 'Submit as finished' }))

    expect(await screen.findByText(/waiting for the customer to confirm/i)).toBeInTheDocument()
    expect(screen.getByText('Replaced the old sockets.')).toBeInTheDocument()
    expect(screen.getByText('Awaiting confirmation')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit as finished' })).not.toBeInTheDocument()
    expect(screen.queryByText(/^completed$/i)).not.toBeInTheDocument() // a worker cannot complete a job
    expect(job.status).toBe('awaiting_confirmation')
  })

  it('asks for a description before sending anything', async () => {
    const { job } = setup({ as: 'worker' })
    const user = renderApp(`/requests/${job.id}`)
    await user.click(await screen.findByRole('button', { name: 'Submit as finished' }))
    expect(await screen.findByText('Describe the work you did.')).toBeInTheDocument()
    expect(calls('POST', `/jobs/${job.id}/completion/`)).toHaveLength(0)
  })

  it('rejects an unsupported photograph without sending the form', async () => {
    const { job } = setup({ as: 'worker' })
    const user = renderApp(`/requests/${job.id}`)
    await user.upload(await screen.findByLabelText(/photographs of the finished work/i), new File(['x'], 'notes.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText(/only JPG, PNG or WebP/i)).toBeInTheDocument()
    expect(calls('POST', `/jobs/${job.id}/completion/`)).toHaveLength(0)
  })

  it('shows the customer\'s reason after a rejection and allows submitting again', async () => {
    const { job } = setup({ as: 'worker', completions: [{ ...submitted(), status: 'rejected', rejection_reason: 'Two sockets still dead.', responded_at: '2026-12-10T10:00:00Z' }] })
    renderApp(`/requests/${job.id}`)
    expect(await screen.findByText(/two sockets still dead/i)).toBeInTheDocument()
    expect(screen.getByText(/did not accept your last submission/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit as finished' })).toBeInTheDocument()
  })

  it('shows the customer feedback once the job is reviewed', async () => {
    const { job } = setup({ as: 'worker', status: 'completed', completions: [{ ...submitted(), status: 'confirmed' }], review: { id: 1, rating: 5, comment: 'Neat and on time.' } })
    renderApp(`/requests/${job.id}`)
    expect(await screen.findByRole('heading', { name: 'Customer feedback' })).toBeInTheDocument()
    expect(screen.getByText('Neat and on time.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit as finished' })).not.toBeInTheDocument()
  })

  it('shows no delivery section to a worker who is not assigned', async () => {
    backend.addUser({ username: 'amina', role: 'customer' })
    seedSession(backend, { username: 'otieno', role: 'worker' })
    backend.addProfile('otieno', { professional_name: 'Otieno' })
    backend.addWorkerSkill('otieno', 'Wiring and rewiring')
    const job = fake.addJob('amina', { title: 'Open job' })
    renderApp(`/requests/${job.id}`)
    expect(await screen.findByRole('heading', { name: 'Respond to this request' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Delivering this job' })).not.toBeInTheDocument()
  })
})

describe('customer: confirming or rejecting', () => {
  it('flags jobs waiting for confirmation on My Requests', async () => {
    setup({ as: 'customer', status: 'awaiting_confirmation', completions: [submitted()] })
    renderApp('/requests')
    expect(await screen.findByText(/1 job is waiting for your confirmation/i)).toBeInTheDocument()
    expect(screen.getByText('Work submitted: please review')).toBeInTheDocument()
  })

  it('does not show the banner when nothing is waiting', async () => {
    setup({ as: 'customer' })
    renderApp('/requests')
    await screen.findByRole('link', { name: 'Rewire kitchen' })
    expect(screen.queryByText(/waiting for your confirmation/i)).not.toBeInTheDocument()
  })

  it('confirms only after a second step, then completes the job', async () => {
    const { job } = setup({ as: 'customer', status: 'awaiting_confirmation', completions: [submitted()] })
    const user = renderApp(`/requests/${job.id}`)

    expect(await screen.findByText('Replaced the old sockets.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirm the work is done' }))
    expect(calls('POST', `/jobs/${job.id}/completion/confirm/`)).toHaveLength(0) // nothing happens on the first click
    await user.click(screen.getByRole('button', { name: 'Yes, it is done' }))

    expect(await screen.findByText(/you confirmed this job/i)).toBeInTheDocument()
    expect(job.status).toBe('completed')
    expect(screen.getByRole('heading', { name: 'Review this worker' })).toBeInTheDocument()
  })

  it('needs a reason to report incomplete work, and shows it afterwards', async () => {
    const { job } = setup({ as: 'customer', status: 'awaiting_confirmation', completions: [submitted()] })
    const user = renderApp(`/requests/${job.id}`)

    await user.click(await screen.findByRole('button', { name: 'Report incomplete work' }))
    await user.click(screen.getByRole('button', { name: 'Send to the worker' }))
    expect(await screen.findByText('Tell the worker what is not finished.')).toBeInTheDocument()
    expect(calls('POST', `/jobs/${job.id}/completion/reject/`)).toHaveLength(0)

    await user.type(screen.getByLabelText('What is not finished?'), 'Two sockets still dead.')
    await user.click(screen.getByRole('button', { name: 'Send to the worker' }))

    expect(await screen.findByText(/the worker was told what is still missing/i)).toBeInTheDocument()
    expect(screen.getByText(/two sockets still dead/i)).toBeInTheDocument()
    expect(job.status).toBe('accepted') // unresolved, not completed or cancelled
    expect(screen.queryByRole('button', { name: 'Confirm the work is done' })).not.toBeInTheDocument()
  })
})

describe('customer: reviewing', () => {
  const completed = (extra = {}) => ({ status: 'completed', completions: [{ ...submitted(), status: 'confirmed' }], ...extra })

  it('offers no review before the job is completed', async () => {
    const { job } = setup({ as: 'customer', status: 'awaiting_confirmation', completions: [submitted()] })
    renderApp(`/requests/${job.id}`)
    await screen.findByText('Replaced the old sockets.')
    expect(screen.queryByRole('heading', { name: 'Review this worker' })).not.toBeInTheDocument()
  })

  it('starts with no rating selected and refuses an empty review', async () => {
    const { job } = setup({ as: 'customer', ...completed() })
    const user = renderApp(`/requests/${job.id}`)
    await screen.findByRole('heading', { name: 'Review this worker' })
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Submit review' }))
    expect(await screen.findByText('Choose a rating from 1 to 5.')).toBeInTheDocument()
    expect(screen.getByText('Write a short review.')).toBeInTheDocument()
    expect(calls('POST', `/jobs/${job.id}/review/`)).toHaveLength(0)
  })

  it('submits a rating and a review, then shows it with an edit option', async () => {
    const { job } = setup({ as: 'customer', ...completed() })
    const user = renderApp(`/requests/${job.id}`)
    await screen.findByRole('heading', { name: 'Review this worker' })

    await user.click(screen.getByLabelText(/4 stars/i))
    await user.type(screen.getByLabelText('Your review'), 'Tidy work.')
    await user.click(screen.getByRole('button', { name: 'Submit review' }))

    expect(await screen.findByRole('heading', { name: 'Your review' })).toBeInTheDocument()
    expect(screen.getByText('Tidy work.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit review' })).not.toBeInTheDocument()
    expect(calls('POST', `/jobs/${job.id}/review/`)[0].body).toEqual({ rating: 4, comment: 'Tidy work.' })
    expect(screen.getByRole('button', { name: 'Edit your review' })).toBeInTheDocument()
  })

  it('lets the customer edit their review', async () => {
    const { job } = setup({ as: 'customer', ...completed({ review: { id: 1, rating: 3, comment: 'Fine.' } }) })
    const user = renderApp(`/requests/${job.id}`)
    await user.click(await screen.findByRole('button', { name: 'Edit your review' }))
    await user.click(screen.getByLabelText(/5 stars/i))
    const comment = screen.getByLabelText('Your review')
    await user.clear(comment)
    await user.type(comment, 'Better on reflection.')
    await user.click(screen.getByRole('button', { name: 'Save review' }))

    expect(await screen.findByText('Better on reflection.')).toBeInTheDocument()
    expect(job.review.rating).toBe(5)
    expect(calls('PATCH', `/jobs/${job.id}/review/`)).toHaveLength(1)
  })

  it('shows a server refusal instead of pretending it worked', async () => {
    const { job } = setup({ as: 'customer', ...completed() })
    const user = renderApp(`/requests/${job.id}`)
    await screen.findByRole('heading', { name: 'Review this worker' })
    job.review = { id: 9, rating: 1, comment: 'Someone beat us to it.' } // reviewed in another tab
    await user.click(screen.getByLabelText(/5 stars/i))
    await user.type(screen.getByLabelText('Your review'), 'Great.')
    await user.click(screen.getByRole('button', { name: 'Submit review' }))
    expect(await screen.findByText(/already reviewed this job/i)).toBeInTheDocument()
  })
})

describe('public: directory and ratings', () => {
  let seen
  function addDirectory(workers) {
    seen = []
    backend.addHandler((config, method, path) => {
      if (path !== '/workers/') return null
      seen.push(config.params ?? {})
      return backend.respond(config, 200, { count: workers.length, next: null, previous: null, results: workers })
    })
  }
  const card = (over = {}) => ({
    id: 1, professional_name: 'Juma Electrical', headline: 'Electrician', years_of_experience: 8,
    availability_status: 'available', availability_label: 'Available', location: 'Nairobi', profile_photo: null,
    skills: ['Wiring and rewiring'], rating_average: null, rating_count: 0, ...over,
  })

  it('needs no sign-in and lists workers with a link to each profile', async () => {
    addDirectory([card()])
    renderApp('/workers')
    expect(await screen.findByRole('link', { name: 'Juma Electrical' })).toHaveAttribute('href', '/workers/1')
    expect(screen.getByText('Wiring and rewiring')).toBeInTheDocument()
  })

  it('says "No ratings yet." for an unreviewed worker and shows real ratings otherwise', async () => {
    addDirectory([card(), card({ id: 2, professional_name: 'Amani Plumbing', rating_average: 4.5, rating_count: 2 })])
    renderApp('/workers')
    await screen.findByRole('link', { name: 'Amani Plumbing' })
    expect(screen.getAllByText('No ratings yet.')).toHaveLength(1)
    expect(screen.getByText('4.5')).toBeInTheDocument()
    expect(screen.getByText('(2 reviews)')).toBeInTheDocument()
  })

  it('sends the search and filters to the server', async () => {
    addDirectory([card()])
    const user = renderApp('/workers')
    await screen.findByRole('link', { name: 'Juma Electrical' })
    await user.type(screen.getByLabelText('Name, trade or skill'), 'electrician')
    await user.type(screen.getByLabelText('Town or area'), 'Nairobi')
    await user.selectOptions(screen.getByLabelText('Availability'), 'Available')
    await user.selectOptions(screen.getByLabelText('Sort by'), 'Highest rated')
    await user.click(screen.getByRole('button', { name: 'Search' }))

    await waitFor(() => expect(seen.at(-1)).toMatchObject({ q: 'electrician', location: 'Nairobi', availability: 'available', sort: 'rating' }))
    expect(await screen.findByRole('button', { name: 'Clear filters' })).toBeInTheDocument()
  })

  it('has a helpful empty state', async () => {
    addDirectory([])
    renderApp('/workers')
    expect(await screen.findByText('No workers yet')).toBeInTheDocument()
  })

  it('shows a profile with its rating and reviews', async () => {
    const profile = backend.addProfile('juma', { professional_name: 'Juma Electrical', rating_average: 4.5, rating_count: 2 })
    backend.addUser({ username: 'juma', role: 'worker' })
    backend.addHandler((config, method, path) => {
      if (path !== `/workers/${profile.id}/reviews/`) return null
      return backend.respond(config, 200, {
        count: 1, next: null, previous: null,
        results: [{ id: 1, rating: 5, comment: 'Neat and on time.', reviewer_name: 'Wanjiru', skill: 'Wiring and rewiring', created_at: '2026-12-10T10:00:00Z', updated_at: '2026-12-10T10:00:00Z' }],
      })
    })
    renderApp(`/workers/${profile.id}`)
    expect(await screen.findByText('Neat and on time.')).toBeInTheDocument()
    expect(screen.getByText('Wanjiru')).toBeInTheDocument()
    const header = screen.getByRole('heading', { level: 1, name: 'Juma Electrical' }).parentElement
    expect(within(header).getByText('(2 reviews)')).toBeInTheDocument()
  })
})
