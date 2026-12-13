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

const PLUMBING_SKILL = 4 // 'Pipe installation' in the fake catalogue

/** A signed-in customer. */
const signInCustomer = (username = 'amina') => seedSession(backend, { username, role: 'customer' })

/** A worker with a profile and one skill. `signedIn` makes them the current user. */
function addWorker(username, skill, name, { signedIn = false } = {}) {
  if (signedIn) seedSession(backend, { username, role: 'worker' })
  else backend.addUser({ username, role: 'worker' })
  const profile = backend.addProfile(username, { professional_name: name })
  backend.addWorkerSkill(username, skill)
  return profile
}

const jobCalls = (method, url) => backend.state.calls.filter((c) => c.method === method && c.url === url)
const png = (name = 'door.png') => new File(['x'], name, { type: 'image/png' })

async function fillRequestForm(user, { title = 'Fix kitchen wiring' } = {}) {
  await user.type(screen.getByLabelText('Title'), title)
  await user.type(screen.getByLabelText('What needs doing?'), 'Sockets trip the breaker.')
  await user.type(screen.getByLabelText('Where is the work?'), 'Nairobi')
}

async function pickOpenSkill(user) {
  const category = await screen.findByLabelText('Type of work')
  await waitFor(() => expect(category).toBeEnabled())
  await user.selectOptions(category, 'Electrical Services')
  const skill = screen.getByLabelText('Skill needed')
  await waitFor(() => expect(skill).toBeEnabled())
  await user.selectOptions(skill, await within(skill).findByRole('option', { name: 'Wiring and rewiring' }))
}

describe('customer: my requests', () => {
  it('invites a customer with no requests to create the first one', async () => {
    signInCustomer()
    renderApp('/requests')
    expect(await screen.findByText(/haven't made a request yet/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create a request' })).toHaveAttribute('href', '/requests/new')
  })

  it("lists only the customer's own requests, with response counts", async () => {
    signInCustomer()
    backend.addUser({ username: 'bilha', role: 'customer' })
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical')
    const mine = fake.addJob('amina', { title: 'Rewire kitchen' })
    fake.addJob('bilha', { title: "Somebody else's job" })
    fake.addResponse(mine, 'juma')
    renderApp('/requests')

    expect(await screen.findByRole('link', { name: 'Rewire kitchen' })).toBeInTheDocument()
    expect(screen.getByText('1 response')).toBeInTheDocument()
    expect(screen.queryByText("Somebody else's job")).not.toBeInTheDocument()
  })

  it('shows a readable error with a retry when the list cannot load', async () => {
    signInCustomer()
    fake.addJob('amina', { title: 'Rewire kitchen' })
    backend.failWith('/jobs/my-requests/', 'network')
    const user = renderApp('/requests')

    const retry = await screen.findByRole('button', { name: 'Try again' })
    backend.clearFailures()
    await user.click(retry)
    expect(await screen.findByRole('link', { name: 'Rewire kitchen' })).toBeInTheDocument()
  })

  it('keeps workers out of the customer pages', async () => {
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical', { signedIn: true })
    renderApp('/requests')
    expect(await screen.findByText(/isn't available for your account/i)).toBeInTheDocument()
    expect(backend.callsTo('/jobs/my-requests/')).toHaveLength(0)
  })
})

describe('customer: creating an open request', () => {
  it('publishes a request and leaves optional fields out', async () => {
    signInCustomer()
    const user = renderApp('/requests/new')
    await pickOpenSkill(user)
    await fillRequestForm(user)
    await user.click(screen.getByRole('button', { name: 'Publish request' }))

    expect(await screen.findByRole('heading', { name: 'Fix kitchen wiring' })).toBeInTheDocument()
    expect(screen.getByText(/your request is published/i)).toBeInTheDocument()
    const body = jobCalls('POST', '/jobs/')[0].body
    expect(body).toMatchObject({ request_type: 'open', skill: 2, title: 'Fix kitchen wiring', location: 'Nairobi' })
    for (const optional of ['worker', 'budget_min', 'budget_max', 'preferred_date']) expect(body).not.toHaveProperty(optional)
  })

  it('asks for the missing fields without calling the server', async () => {
    signInCustomer()
    const user = renderApp('/requests/new')
    await screen.findByLabelText('Type of work')
    await user.click(screen.getByRole('button', { name: 'Publish request' }))

    expect(await screen.findByText('Give the request a short title.')).toBeInTheDocument()
    expect(screen.getByText('Describe the work you need done.')).toBeInTheDocument()
    expect(screen.getByText('Say where the work is.')).toBeInTheDocument()
    expect(screen.getByText('Choose the skill you need.')).toBeInTheDocument()
    expect(jobCalls('POST', '/jobs/')).toHaveLength(0)
  })

  it('checks the budget range before sending', async () => {
    signInCustomer()
    const user = renderApp('/requests/new')
    await pickOpenSkill(user)
    await fillRequestForm(user)
    await user.type(screen.getByLabelText('From'), '900')
    await user.type(screen.getByLabelText('To'), '100')
    await user.click(screen.getByRole('button', { name: 'Publish request' }))

    expect(await screen.findByText('The maximum cannot be below the minimum.')).toBeInTheDocument()
    expect(jobCalls('POST', '/jobs/')).toHaveLength(0)
  })

  it('refuses photographs that are not images and keeps the valid ones', async () => {
    signInCustomer()
    const user = renderApp('/requests/new')
    const input = await screen.findByLabelText(/reference photographs/i)
    await user.upload(input, new File(['x'], 'notes.txt', { type: 'text/plain' }))
    expect(await screen.findByText(/only JPG, PNG or WebP/i)).toBeInTheDocument()

    await user.upload(input, png('door.png'))
    expect(await screen.findByText('door.png')).toBeInTheDocument()
    expect(screen.queryByText('notes.txt', { selector: 'span' })).not.toBeInTheDocument()
  })

  it('stops at five photographs', async () => {
    signInCustomer()
    const user = renderApp('/requests/new')
    const input = await screen.findByLabelText(/reference photographs/i)
    await user.upload(input, ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => png(`${n}.png`)))

    expect(await screen.findByText(/up to 5 photographs/i)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(5)
  })

  it('uploads the photographs after the request exists', async () => {
    signInCustomer()
    const user = renderApp('/requests/new')
    await pickOpenSkill(user)
    await fillRequestForm(user)
    await user.upload(screen.getByLabelText(/reference photographs/i), [png('one.png'), png('two.png')])
    await user.click(screen.getByRole('button', { name: 'Publish request' }))

    await screen.findByRole('heading', { name: 'Fix kitchen wiring' })
    expect(jobCalls('POST', '/jobs/1/images/')).toHaveLength(2)
  })

  it('keeps the request and says so when a photograph cannot be uploaded', async () => {
    signInCustomer()
    const user = renderApp('/requests/new')
    await pickOpenSkill(user)
    await fillRequestForm(user)
    await user.upload(screen.getByLabelText(/reference photographs/i), png('corrupt.png'))
    await user.click(screen.getByRole('button', { name: 'Publish request' }))

    expect(await screen.findByRole('heading', { name: 'Fix kitchen wiring' })).toBeInTheDocument()
    expect(screen.getByText(/1 photograph could not be uploaded/i)).toBeInTheDocument()
    expect(fake.jobs).toHaveLength(1)
  })
})

describe('customer: asking a worker directly', () => {
  it('starts from the worker profile and offers only that worker’s skills', async () => {
    signInCustomer()
    const juma = addWorker('juma', 'Wiring and rewiring', 'Juma Electrical')
    backend.addWorkerSkill('juma', 'Fault diagnosis')
    const user = renderApp(`/workers/${juma.id}`)

    await user.click(await screen.findByRole('link', { name: 'Request this worker' }))
    expect(await screen.findByRole('heading', { name: /ask juma electrical for help/i })).toBeInTheDocument()
    const skill = screen.getByLabelText('Skill needed')
    expect(within(skill).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Choose a skill',
      'Fault diagnosis (Electrical Services)',
      'Wiring and rewiring (Electrical Services)',
    ])

    await user.selectOptions(skill, 'Wiring and rewiring (Electrical Services)')
    await fillRequestForm(user)
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(await screen.findByText(/your request was sent to juma electrical/i)).toBeInTheDocument()
    expect(jobCalls('POST', '/jobs/')[0].body).toMatchObject({ request_type: 'direct', worker: juma.id, skill: 2 })
  })

  it('does not offer the request button to workers or visitors', async () => {
    const juma = addWorker('juma', 'Wiring and rewiring', 'Juma Electrical', { signedIn: true })
    renderApp(`/workers/${juma.id}`)
    expect(await screen.findByRole('heading', { name: /juma electrical/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Request this worker' })).not.toBeInTheDocument()
  })

  it('says so when the worker does not exist', async () => {
    signInCustomer()
    renderApp('/requests/new?worker=999')
    expect(await screen.findByText(/that worker isn't available/i)).toBeInTheDocument()
  })
})

describe('customer: managing a request and its responses', () => {
  function setup() {
    signInCustomer()
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical')
    addWorker('volta', 'Wiring and rewiring', 'Volta Sparks')
    const job = fake.addJob('amina', { title: 'Rewire kitchen' })
    fake.addResponse(job, 'juma', { message: 'I can start Monday', proposed_price: '1500', estimated_completion_days: 2 })
    fake.addResponse(job, 'volta', { message: 'Available today' })
    return job
  }

  it('shows each response with its worker, message and details', async () => {
    const job = setup()
    renderApp(`/requests/${job.id}`)

    expect(await screen.findByText('I can start Monday')).toBeInTheDocument()
    expect(screen.getByText('Available today')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Juma Electrical' })).toHaveAttribute('href', '/workers/1')
    expect(screen.getByText(/estimated time: 2 days/i)).toBeInTheDocument()
  })

  it('asks for confirmation, accepts one response and declines the rest', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)

    await user.click(await screen.findByRole('button', { name: 'Accept response from Juma Electrical' }))
    expect(fake.responses.every((r) => r.status === 'pending')).toBe(true) // nothing happens until confirmed
    await user.click(screen.getByRole('button', { name: 'Yes, accept' }))

    expect(await screen.findByText(/you accepted juma electrical's response/i)).toBeInTheDocument()
    expect(fake.jobs[0]).toMatchObject({ status: 'accepted', assignedTo: 'juma' })
    expect(await screen.findByText('Declined')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /accept response from/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel request' })).not.toBeInTheDocument()
  })

  it('lets the customer change their mind at the confirmation step', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)
    await user.click(await screen.findByRole('button', { name: 'Accept response from Juma Electrical' }))
    await user.click(screen.getByRole('button', { name: 'Not yet' }))

    expect(jobCalls('POST', `/jobs/${job.id}/responses/1/accept/`)).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Accept response from Juma Electrical' })).toBeInTheDocument()
  })

  it('declining one response keeps an open request open', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)
    await user.click(await screen.findByRole('button', { name: 'Decline response from Juma Electrical' }))

    expect(await screen.findByText(/you declined juma electrical's response/i)).toBeInTheDocument()
    expect(fake.jobs[0].status).toBe('open')
    expect(screen.getByRole('button', { name: 'Accept response from Volta Sparks' })).toBeInTheDocument()
  })

  it('shows the server message when an action is refused', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)
    await user.click(await screen.findByRole('button', { name: 'Accept response from Juma Electrical' }))
    fake.responses[0].status = 'withdrawn' // changed by the worker after the page loaded
    await user.click(screen.getByRole('button', { name: 'Yes, accept' }))

    expect(await screen.findByText(/withdrawn response cannot be accepted/i)).toBeInTheDocument()
    expect(fake.jobs[0].status).toBe('open')
  })

  it('cancels after confirmation and declines pending responses', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)
    await user.click(await screen.findByRole('button', { name: 'Cancel request' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel it' }))

    expect(await screen.findByText('This request was cancelled.')).toBeInTheDocument()
    expect(fake.jobs[0].status).toBe('cancelled')
    expect(fake.responses.map((r) => r.status)).toEqual(['declined', 'declined'])
    expect(screen.queryByRole('button', { name: 'Edit request' })).not.toBeInTheDocument()
  })

  it('edits the request and sends only editable fields', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)
    await user.click(await screen.findByRole('button', { name: 'Edit request' }))
    const title = screen.getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Rewire the whole kitchen')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('heading', { name: 'Rewire the whole kitchen' })).toBeInTheDocument()
    expect(screen.getByText('Your changes were saved.')).toBeInTheDocument()
    const body = jobCalls('PATCH', `/jobs/${job.id}/`)[0].body
    expect(body.title).toBe('Rewire the whole kitchen')
    for (const locked of ['skill', 'request_type', 'status', 'worker']) expect(body).not.toHaveProperty(locked)
  })

  it('validates the edit form before sending', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)
    await user.click(await screen.findByRole('button', { name: 'Edit request' }))
    await user.clear(screen.getByLabelText('Title'))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Give the request a short title.')).toBeInTheDocument()
    expect(jobCalls('PATCH', `/jobs/${job.id}/`)).toHaveLength(0)
  })

  it("does not reveal another customer's request", async () => {
    signInCustomer()
    backend.addUser({ username: 'bilha', role: 'customer' })
    const other = fake.addJob('bilha', { title: 'Private job' })
    renderApp(`/requests/${other.id}`)

    expect(await screen.findByText(/this request isn't available/i)).toBeInTheDocument()
    expect(screen.queryByText('Private job')).not.toBeInTheDocument()
  })
})

describe('worker: finding requests', () => {
  it('lists only open requests for the worker’s skills', async () => {
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical', { signedIn: true })
    addWorker('volta', 'Wiring and rewiring', 'Volta Sparks')
    backend.addUser({ username: 'amina', role: 'customer' })
    fake.addJob('amina', { title: 'Rewire kitchen' })
    fake.addJob('amina', { title: 'Fix a tap', skillId: PLUMBING_SKILL })
    fake.addJob('amina', { title: 'Private job', request_type: 'direct', status: 'pending', assignedTo: 'volta' })
    fake.addJob('amina', { title: 'Cancelled job', status: 'cancelled' })
    renderApp('/work/available')

    expect(await screen.findByRole('link', { name: 'Rewire kitchen' })).toBeInTheDocument()
    for (const hidden of ['Fix a tap', 'Private job', 'Cancelled job']) expect(screen.queryByText(hidden)).not.toBeInTheDocument()
  })

  it('shows requests sent to the worker, and only those', async () => {
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical', { signedIn: true })
    addWorker('volta', 'Wiring and rewiring', 'Volta Sparks')
    backend.addUser({ username: 'amina', role: 'customer' })
    fake.addJob('amina', { title: 'For Juma', request_type: 'direct', status: 'pending', assignedTo: 'juma' })
    fake.addJob('amina', { title: 'For Volta', request_type: 'direct', status: 'pending', assignedTo: 'volta' })
    renderApp('/work/sent')

    expect(await screen.findByRole('link', { name: 'For Juma' })).toBeInTheDocument()
    expect(screen.queryByText('For Volta')).not.toBeInTheDocument()
  })

  it('explains an empty list', async () => {
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical', { signedIn: true })
    renderApp('/work/available')
    expect(await screen.findByText(/no open requests match your skills/i)).toBeInTheDocument()
  })

  it('asks a worker without a profile to create one first', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    renderApp('/work/available')
    expect(await screen.findByText(/create your profile first/i)).toBeInTheDocument()
  })

  it('keeps customers out of the worker pages', async () => {
    signInCustomer()
    renderApp('/work/available')
    expect(await screen.findByText(/isn't available for your account/i)).toBeInTheDocument()
    expect(backend.callsTo('/jobs/available/')).toHaveLength(0)
  })

  it('shows a request without revealing who asked', async () => {
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical', { signedIn: true })
    backend.addUser({ username: 'amina', role: 'customer' })
    const job = fake.addJob('amina', { title: 'Rewire kitchen', budget_min: '1000', budget_max: '2000' })
    renderApp(`/requests/${job.id}`)

    expect(await screen.findByRole('heading', { name: 'Rewire kitchen' })).toBeInTheDocument()
    expect(screen.getByText('Kitchen sockets trip the breaker.')).toBeInTheDocument()
    expect(screen.queryByText(/amina/i)).not.toBeInTheDocument()
  })

  it("cannot open another worker's direct request", async () => {
    addWorker('otieno', 'Pipe installation', 'Otieno Plumbing', { signedIn: true })
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical')
    backend.addUser({ username: 'amina', role: 'customer' })
    const job = fake.addJob('amina', { title: 'Private job', request_type: 'direct', status: 'pending', assignedTo: 'juma' })
    renderApp(`/requests/${job.id}`)

    expect(await screen.findByText(/this request isn't available/i)).toBeInTheDocument()
    expect(screen.queryByText('Private job')).not.toBeInTheDocument()
  })
})

describe('worker: responding', () => {
  function setup() {
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical', { signedIn: true })
    backend.addUser({ username: 'amina', role: 'customer' })
    return fake.addJob('amina', { title: 'Rewire kitchen' })
  }

  it('sends a response with an optional price and time', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)
    await user.type(await screen.findByLabelText('Message to the customer'), 'I can start Monday')
    await user.type(screen.getByLabelText('Proposed price (optional)'), '1500')
    await user.type(screen.getByLabelText('Estimated days to complete (optional)'), '2')
    await user.click(screen.getByRole('button', { name: 'Send response' }))

    expect(await screen.findByText('Your response was sent to the customer.')).toBeInTheDocument()
    expect(jobCalls('POST', `/jobs/${job.id}/respond/`)[0].body).toEqual({
      message: 'I can start Monday',
      proposed_price: '1500',
      estimated_completion_days: 2,
    })
    expect(screen.queryByRole('button', { name: 'Send response' })).not.toBeInTheDocument() // no duplicate
    expect(fake.responses).toHaveLength(1)
  })

  it('needs only a message', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)
    await user.click(await screen.findByRole('button', { name: 'Send response' }))
    expect(await screen.findByText('Write a short message to the customer.')).toBeInTheDocument()
    expect(jobCalls('POST', `/jobs/${job.id}/respond/`)).toHaveLength(0)

    await user.type(screen.getByLabelText('Message to the customer'), 'Happy to help')
    await user.click(screen.getByRole('button', { name: 'Send response' }))
    expect(await screen.findByText('Your response was sent to the customer.')).toBeInTheDocument()
  })

  it('rejects an invalid price or number of days', async () => {
    const job = setup()
    const user = renderApp(`/requests/${job.id}`)
    await user.type(await screen.findByLabelText('Message to the customer'), 'Happy to help')
    await user.type(screen.getByLabelText('Estimated days to complete (optional)'), '0')
    await user.click(screen.getByRole('button', { name: 'Send response' }))

    expect(await screen.findByText(/whole number of days from 1 to 365/i)).toBeInTheDocument()
    expect(jobCalls('POST', `/jobs/${job.id}/respond/`)).toHaveLength(0)
  })

  it('shows the server message if the request closed meanwhile', async () => {
    const job = setup()
    job.request_type = 'direct' // addressed to this worker, so it stays visible to them once closed
    job.assignedTo = 'juma'
    job.status = 'pending'
    const user = renderApp(`/requests/${job.id}`)
    await user.type(await screen.findByLabelText('Message to the customer'), 'Happy to help')
    job.status = 'cancelled'
    await user.click(screen.getByRole('button', { name: 'Send response' }))

    expect(await screen.findByText(/no longer accepting responses/i)).toBeInTheDocument()
    expect(fake.responses).toHaveLength(0)
  })

  it('edits and withdraws a pending response', async () => {
    const job = setup()
    fake.addResponse(job, 'juma', { message: 'First offer' })
    const user = renderApp(`/requests/${job.id}`)

    await user.click(await screen.findByRole('button', { name: 'Edit response' }))
    const message = screen.getByLabelText('Message to the customer')
    expect(message).toHaveValue('First offer')
    await user.clear(message)
    await user.type(message, 'Better offer')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Your response was updated.')).toBeInTheDocument()
    expect(fake.responses[0].message).toBe('Better offer')

    await user.click(screen.getByRole('button', { name: 'Withdraw' }))
    await user.click(screen.getByRole('button', { name: 'Yes, withdraw' }))
    expect(await screen.findByText('You withdrew your response.')).toBeInTheDocument()
    expect(fake.responses[0].status).toBe('withdrawn')
    expect(screen.queryByRole('button', { name: 'Edit response' })).not.toBeInTheDocument()
  })

  it('tells the worker when the customer accepted their response', async () => {
    const job = setup()
    fake.addResponse(job, 'juma', { status: 'accepted' })
    job.status = 'accepted'
    job.assignedTo = 'juma'
    renderApp(`/requests/${job.id}`)

    expect(await screen.findByText(/the customer accepted your response/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument()
  })

  it('lists my responses with their status', async () => {
    const job = setup()
    fake.addResponse(job, 'juma', { message: 'First offer', status: 'declined' })
    renderApp('/work/responses')

    expect(await screen.findByRole('link', { name: 'Rewire kitchen' })).toHaveAttribute('href', `/requests/${job.id}`)
    expect(screen.getByText('Declined')).toBeInTheDocument()
  })

  it('invites a worker with no responses to browse requests', async () => {
    addWorker('juma', 'Wiring and rewiring', 'Juma Electrical', { signedIn: true })
    renderApp('/work/responses')
    expect(await screen.findByText(/haven't responded to a request yet/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse available requests' })).toHaveAttribute('href', '/work/available')
  })
})
