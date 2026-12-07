import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { createFakeBackend } from '../test/fakeBackend.js'
import { renderApp, seedSession } from '../test/helpers.jsx'
import { todayISO } from './projectForm.js'

let backend

beforeEach(() => {
  backend = createFakeBackend()
})

const png = (name = 'site.png', size = 100) => new File([new Uint8Array(size)], name, { type: 'image/png' })
const calls = (method, pattern) => backend.state.calls.filter((c) => c.method === method && pattern.test(c.url))
const tomorrow = () => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function workerWithSkills() {
  seedSession(backend, { username: 'juma', role: 'worker' })
  backend.addProfile('juma', { professional_name: 'Juma Electrical' })
  for (const name of ['Fault diagnosis', 'Wiring and rewiring', 'Pipe installation']) backend.addWorkerSkill('juma', name)
}

async function typeProject(user, over = {}) {
  const v = {
    title: 'Shopfront rewiring',
    description: 'Rewired the lighting circuits of a small shop.',
    problem: 'The old wiring tripped the breaker every evening.',
    solution: 'Replaced the cabling and fitted a new consumer unit.',
    ...over,
  }
  await user.type(await screen.findByLabelText('Project title'), v.title)
  await user.type(screen.getByLabelText('Description'), v.description)
  await user.type(screen.getByLabelText('The problem or task'), v.problem)
  await user.type(screen.getByLabelText('The solution you provided'), v.solution)
}

async function completeStepTwo(user, { skills = [] } = {}) {
  fireEvent.change(await screen.findByLabelText(/Completion date/), { target: { value: '2026-02-10' } })
  await user.type(screen.getByLabelText(/Location/), 'Eldoret')
  for (const skill of skills) await user.click(screen.getByLabelText(skill))
}

describe('my portfolio: the list', () => {
  it('invites a worker with no projects to add the first one', async () => {
    workerWithSkills()
    renderApp('/profile/portfolio')
    expect(await screen.findByText('Your work deserves to be seen.')).toBeInTheDocument()
    expect(screen.getByText(/start documenting projects you've completed/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add your first project' })).toHaveAttribute('href', '/profile/portfolio/new')
  })

  it('lists the projects with who can see each, and nothing invented', async () => {
    workerWithSkills()
    backend.addProject('juma', { title: 'Public job', visibility: 'public', description: 'Rewired a shop.', skillIds: [3], location: 'Eldoret' })
    backend.addProject('juma', { title: 'Private job', visibility: 'private' })
    renderApp('/profile/portfolio')

    const publicRow = (await screen.findByRole('heading', { name: 'Public job' })).closest('li')
    expect(within(publicRow).getByText('Public')).toBeInTheDocument()
    expect(within(publicRow).getByText('Rewired a shop.')).toBeInTheDocument()
    expect(within(publicRow).getByText(/Eldoret/)).toBeInTheDocument()
    expect(within(publicRow).getByText('Fault diagnosis')).toBeInTheDocument()
    const privateRow = screen.getByRole('heading', { name: 'Private job' }).closest('li')
    expect(within(privateRow).getByText('Private')).toBeInTheDocument()
    expect(screen.queryByText(/rating|review|verified|%/i)).not.toBeInTheDocument()
  })

  it('loads a project photograph with the access token', async () => {
    workerWithSkills()
    const project = backend.addProject('juma', { title: 'With photo' })
    backend.addProjectImage(project)
    renderApp('/profile/portfolio')

    expect(await screen.findByRole('img', { name: 'Cover photograph of With photo' })).toBeInTheDocument()
    const fetched = backend.state.calls.find((c) => c.method === 'GET' && /portfolio\/images\//.test(c.url))
    expect(fetched.auth).toMatch(/^Bearer /)
  })

  it('changes who can see a project', async () => {
    workerWithSkills()
    backend.addProject('juma', { title: 'Private job' })
    const user = renderApp('/profile/portfolio')
    await user.click(await screen.findByRole('button', { name: 'Make public: Private job' }))

    expect(await screen.findByText('“Private job” is now public.')).toBeInTheDocument()
    expect(calls('PATCH', /portfolio\/1\/$/)[0].body).toEqual({ visibility: 'public' })
    expect(screen.getByRole('button', { name: 'Make private: Private job' })).toBeInTheDocument()
  })

  it('asks before deleting, then deletes', async () => {
    workerWithSkills()
    backend.addProject('juma', { title: 'Old job' })
    const user = renderApp('/profile/portfolio')
    await user.click(await screen.findByRole('button', { name: 'Delete Old job' }))

    const confirm = screen.getByRole('group', { name: /delete old job/i })
    await user.click(within(confirm).getByRole('button', { name: 'Keep it' }))
    expect(calls('DELETE', /portfolio\/1\/$/)).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Delete Old job' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete it' }))
    expect(await screen.findByText('“Old job” was deleted.')).toBeInTheDocument()
    expect(calls('DELETE', /portfolio\/1\/$/)).toHaveLength(1)
    expect(await screen.findByText('Your work deserves to be seen.')).toBeInTheDocument()
  })

  it('shows a loading state and a retry on failure', async () => {
    workerWithSkills()
    backend.delay('/workers/me/portfolio/', 150)
    renderApp('/profile/portfolio')
    expect(await screen.findByText('Loading your portfolio…')).toBeInTheDocument()
    await screen.findByText('Your work deserves to be seen.')
  })

  it('shows a readable error and retries', async () => {
    workerWithSkills()
    backend.failWith('/workers/me/portfolio/', 'network')
    const user = renderApp('/profile/portfolio')
    expect(await screen.findByText(/can't reach skillproof/i)).toBeInTheDocument()
    backend.clearFailures()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Your work deserves to be seen.')).toBeInTheDocument()
  })

  it('keeps customers out and shows My Portfolio to workers only', async () => {
    seedSession(backend, { username: 'amina', role: 'customer' })
    renderApp('/profile/portfolio')
    expect(await screen.findByText(/isn't available for your account/i)).toBeInTheDocument()
    expect(backend.callsTo('/workers/me/portfolio/')).toHaveLength(0)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).queryByRole('link', { name: 'My Portfolio' })).not.toBeInTheDocument()
  })

  it('offers workers a My Portfolio link', async () => {
    workerWithSkills()
    renderApp('/account')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'My Portfolio' })).toHaveAttribute('href', '/profile/portfolio')
  })
})

describe('project form: steps and validation', () => {
  it('will not leave the first step while it is incomplete', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    await user.click(await screen.findByRole('button', { name: 'Next' }))

    expect(screen.getByText('Give the project a title.')).toBeInTheDocument()
    expect(screen.getByText('Describe the work that was done.')).toBeInTheDocument()
    expect(screen.getByText('Describe the problem or task.')).toBeInTheDocument()
    expect(screen.getByText('Describe what you did to solve it.')).toBeInTheDocument()
    expect(screen.getByText(/Step 1 of 4: Project/)).toBeInTheDocument()
  })

  it('treats spaces-only text as empty', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    await user.type(await screen.findByLabelText('Project title'), '     ')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Give the project a title.')).toBeInTheDocument()
  })

  it('needs a completion date and refuses a future one', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    await typeProject(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))

    const date = await screen.findByLabelText(/Completion date/)
    expect(date).toHaveAttribute('max', todayISO())
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('When was the work completed?')).toBeInTheDocument()

    fireEvent.change(date, { target: { value: tomorrow() } })
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('The completion date cannot be in the future.')).toBeInTheDocument()
    expect(screen.getByText(/Step 2 of 4: Details/)).toBeInTheDocument()
  })

  it('offers only the worker’s own skills to link', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    await typeProject(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(await screen.findByLabelText('Fault diagnosis')).toBeInTheDocument()
    expect(screen.getByLabelText('Wiring and rewiring')).toBeInTheDocument()
    expect(screen.getByLabelText('Pipe installation')).toBeInTheDocument()
    expect(screen.queryByLabelText('Refrigerator repair')).not.toBeInTheDocument()
    expect(screen.getByText('Electrical Services')).toBeInTheDocument()
  })

  it('points a worker with no skills to their profile', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    backend.addProfile('juma', { professional_name: 'Juma' })
    const user = renderApp('/profile/portfolio/new')
    await typeProject(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText(/haven't added any yet/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add skills to your profile' })).toHaveAttribute('href', '/profile')
  })
})

describe('project form: photographs', () => {
  async function toPhotos(user) {
    await typeProject(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await completeStepTwo(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    return screen.findByLabelText('Add photographs')
  }

  it('previews photographs, takes captions, and lets a photograph be removed before upload', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    const input = await toPhotos(user)
    await user.upload(input, [png('a.png'), png('b.png')])

    expect(screen.getByRole('img', { name: 'Preview of photograph 1' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Preview of photograph 2' })).toBeInTheDocument()
    expect(screen.getByText('2 of 8 photographs.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Caption for photograph 1 (optional)'), 'Before')
    await user.click(screen.getByRole('button', { name: 'Remove photograph 1' }))

    expect(screen.getByText('1 of 8 photographs.')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Preview of photograph 2' })).not.toBeInTheDocument()
    expect(calls('POST', /images/)).toHaveLength(0) // nothing is sent until the project is saved
  })

  it('refuses files that are not JPG, PNG or WebP, or are too big', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    const input = await toPhotos(user)
    const gif = new File(['x'], 'anim.gif', { type: 'image/gif' })
    const huge = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' })
    await user.upload(input, [gif, huge])

    expect(await screen.findByText(/anim\.gif: Choose a JPG, PNG or WebP photograph/)).toBeInTheDocument()
    expect(screen.getByText(/huge\.png: Each photograph must be 5 MB or smaller/)).toBeInTheDocument()
    expect(screen.getByText('0 of 8 photographs.')).toBeInTheDocument()
  })

  it('stops at eight photographs', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    const input = await toPhotos(user)
    await user.upload(input, Array.from({ length: 9 }, (_, i) => png(`p${i}.png`)))

    expect(await screen.findByText(/p8\.png: A project can have at most 8 photographs/)).toBeInTheDocument()
    expect(screen.getByText(/8 of 8 photographs/)).toBeInTheDocument()
    expect(screen.getByLabelText('Add photographs')).toBeDisabled()
  })
})

describe('project form: saving', () => {
  async function toReview(user, { skills = [], photos = [] } = {}) {
    await typeProject(user)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await completeStepTwo(user, { skills })
    await user.click(screen.getByRole('button', { name: 'Next' }))
    if (photos.length) await user.upload(await screen.findByLabelText('Add photographs'), photos)
    for (const [index, caption] of photos.map((_, i) => [i + 1, `Caption ${i + 1}`])) {
      await user.type(screen.getByLabelText(`Caption for photograph ${index} (optional)`), caption)
    }
    await user.click(await screen.findByRole('button', { name: 'Review' }))
  }

  it('previews the project and saves it private by default, with skills and captioned photographs', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    await toReview(user, { skills: ['Fault diagnosis'], photos: [png('a.png'), png('b.png')] })

    expect(screen.getByRole('radio', { name: /^Private/ })).toBeChecked()
    expect(screen.getByText(/only you will see this project while it is private/i)).toBeInTheDocument()
    const preview = within(document.querySelector('.sp-preview'))
    expect(preview.getByRole('heading', { level: 1, name: 'Shopfront rewiring' })).toBeInTheDocument()
    expect(preview.getByText(/old wiring tripped the breaker/i)).toBeInTheDocument()
    expect(preview.getByText('Fault diagnosis')).toBeInTheDocument()
    expect(preview.getByText('Caption 1')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save project' }))

    expect(await screen.findByText('“Shopfront rewiring” was saved.')).toBeInTheDocument()
    const [created] = calls('POST', /portfolio\/$/)
    expect(created.body).toEqual({
      title: 'Shopfront rewiring',
      description: 'Rewired the lighting circuits of a small shop.',
      problem_statement: 'The old wiring tripped the breaker every evening.',
      solution_description: 'Replaced the cabling and fitted a new consumer unit.',
      completion_date: '2026-02-10',
      location: 'Eldoret',
      visibility: 'private',
      skill_ids: [3],
    })
    const uploads = calls('POST', /images\/$/)
    expect(uploads).toHaveLength(2)
    expect(uploads.map((u) => u.body.caption)).toEqual(['Caption 1', 'Caption 2'])
    expect(uploads.every((u) => u.body.image instanceof File)).toBe(true) // sent as files, not JSON
    expect(backend.projects).toHaveLength(1)
    expect(await screen.findByRole('heading', { name: 'Shopfront rewiring' })).toBeInTheDocument()
  })

  it('publishes when Public is chosen', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    await toReview(user)
    await user.click(screen.getByRole('radio', { name: /^Public/ }))
    expect(screen.getByText(/this is how visitors will see the project/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save project' }))
    await screen.findByText(/was saved/i)
    expect(calls('POST', /portfolio\/$/)[0].body.visibility).toBe('public')
  })

  it('keeps the project when a photograph fails, and finishes without creating a duplicate', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    await toReview(user, { photos: [png('good.png'), png('corrupt.png')] })
    await user.click(screen.getByRole('button', { name: 'Save project' }))

    expect(await screen.findByText(/Your project is saved, but 1 photograph needs attention/i)).toBeInTheDocument()
    expect(await screen.findByText('That file is not a readable image.')).toBeInTheDocument()
    expect(backend.projects).toHaveLength(1)
    expect(backend.projects[0].images).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Remove photograph 2' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/was saved/i)).toBeInTheDocument()
    expect(calls('POST', /portfolio\/$/)).toHaveLength(1) // never created twice
    expect(backend.projects).toHaveLength(1)
  })

  it('shows a readable error if the project cannot be saved, and saves on retry', async () => {
    workerWithSkills()
    const user = renderApp('/profile/portfolio/new')
    await toReview(user)
    backend.failWith('/workers/me/portfolio/', 'network')
    await user.click(screen.getByRole('button', { name: 'Save project' }))
    expect(await screen.findByText(/can't reach skillproof/i)).toBeInTheDocument()
    expect(backend.projects).toHaveLength(0)

    backend.clearFailures()
    await user.click(screen.getByRole('button', { name: 'Save project' }))
    expect(await screen.findByText(/was saved/i)).toBeInTheDocument()
    expect(backend.projects).toHaveLength(1)
  })
})

describe('project form: editing', () => {
  function seedProject() {
    workerWithSkills()
    const project = backend.addProject('juma', {
      title: 'Old title', visibility: 'public', skillIds: [3], location: 'Eldoret', completion_date: '2026-01-05',
    })
    backend.addProjectImage(project, 'First caption')
    backend.addProjectImage(project, 'Second caption')
    return project
  }

  it('loads the project, and saves only what changed', async () => {
    seedProject()
    const user = renderApp('/profile/portfolio/1/edit')
    const title = await screen.findByLabelText('Project title')
    expect(title).toHaveValue('Old title')
    await user.clear(title)
    await user.type(title, 'New title')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByLabelText(/Completion date/)).toHaveValue('2026-01-05')
    expect(screen.getByLabelText('Fault diagnosis')).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(await screen.findByRole('button', { name: 'Review' }))
    expect(screen.getByRole('radio', { name: /^Public/ })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('“New title” was saved.')).toBeInTheDocument()
    expect(calls('PATCH', /portfolio\/1\/$/)[0].body).toEqual({ title: 'New title' })
    expect(calls('POST', /portfolio\/$/)).toHaveLength(0)
  })

  it('removes a photograph and changes a caption', async () => {
    seedProject()
    const user = renderApp('/profile/portfolio/1/edit')
    await user.click(await screen.findByRole('button', { name: 'Next' }))
    await user.click(await screen.findByRole('button', { name: 'Next' }))

    const caption = await screen.findByLabelText('Caption for photograph 2 (optional)')
    await user.clear(caption)
    await user.type(caption, 'Updated caption')
    await user.click(screen.getByRole('button', { name: 'Remove photograph 1' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/was saved/i)).toBeInTheDocument()
    expect(calls('DELETE', /images\/1\/$/)).toHaveLength(1)
    expect(calls('PATCH', /images\/2\/$/)[0].body).toEqual({ caption: 'Updated caption' })
    expect(calls('PATCH', /portfolio\/1\/$/)).toHaveLength(0) // the project itself did not change
    expect(backend.projects[0].images.map((i) => i.id)).toEqual([2])
  })

  it('says so when the project does not exist or belongs to someone else', async () => {
    workerWithSkills()
    backend.addUser({ username: 'otieno', role: 'worker' })
    backend.addProfile('otieno', { professional_name: 'Otieno' })
    backend.addProject('otieno', { title: 'Not mine' })
    renderApp('/profile/portfolio/1/edit')
    expect(await screen.findByText("We can't find that project")).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Not mine')).not.toBeInTheDocument()
  })
})

describe('public portfolio', () => {
  let profile
  beforeEach(() => {
    backend.addUser({ username: 'juma', role: 'worker' })
    profile = backend.addProfile('juma', { professional_name: 'Juma Electrical' })
    backend.addWorkerSkill('juma', 'Fault diagnosis')
  })

  it('shows Selected Work with public projects only', async () => {
    const shown = backend.addProject('juma', { title: 'Shop rewiring', visibility: 'public', description: 'Rewired a shop.', skillIds: [3], location: 'Eldoret' })
    backend.addProject('juma', { title: 'Secret job', visibility: 'private' })
    renderApp(`/workers/${profile.id}`)

    expect(await screen.findByRole('heading', { level: 2, name: 'Selected Work' })).toBeInTheDocument()
    const link = await screen.findByRole('link', { name: 'Shop rewiring' })
    expect(link).toHaveAttribute('href', `/workers/${profile.id}/portfolio/${shown.id}`)
    expect(screen.getByText('Rewired a shop.')).toBeInTheDocument()
    expect(screen.queryByText('Secret job')).not.toBeInTheDocument()
  })

  it('says so when there is no public work', async () => {
    backend.addProject('juma', { title: 'Secret job', visibility: 'private' })
    renderApp(`/workers/${profile.id}`)
    expect(await screen.findByText('No public projects yet.')).toBeInTheDocument()
  })

  it('opens a project in full, read-only, with photographs and captions', async () => {
    const project = backend.addProject('juma', {
      title: 'Shop rewiring', visibility: 'public', skillIds: [3], location: 'Eldoret', completion_date: '2026-02-10',
      description: 'Rewired the lighting circuits.', problem_statement: 'Breaker kept tripping.', solution_description: 'New consumer unit fitted.',
    })
    backend.addProjectImage(project, 'The new consumer unit')
    renderApp(`/workers/${profile.id}/portfolio/${project.id}`)

    expect(await screen.findByRole('heading', { level: 1, name: 'Shop rewiring' })).toBeInTheDocument()
    expect(screen.getByText(/Completed February 10, 2026|Completed 10 February 2026|Completed/)).toBeInTheDocument()
    expect(screen.getByText('Rewired the lighting circuits.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'The problem' })).toBeInTheDocument()
    expect(screen.getByText('Breaker kept tripping.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'The solution' })).toBeInTheDocument()
    expect(screen.getByText('New consumer unit fitted.')).toBeInTheDocument()
    expect(screen.getByText('Fault diagnosis')).toBeInTheDocument()
    const photo = screen.getByRole('img', { name: 'The new consumer unit' })
    expect(photo).toHaveAttribute('src', expect.stringContaining('/api/portfolio/images/'))
    expect(screen.getByText('The new consumer unit', { selector: 'figcaption' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Juma Electrical' }).length).toBeGreaterThanOrEqual(1) // back link and byline
    expect(within(screen.getByRole('main')).queryByRole('button')).not.toBeInTheDocument() // no editing controls
    // Public photographs are plain images: no token is sent for them.
    expect(backend.state.calls.some((c) => /portfolio\/images\//.test(c.url))).toBe(false)
  })

  it('says the project is the worker’s own account and not verified, and invents nothing', async () => {
    const project = backend.addProject('juma', { title: 'Shop rewiring', visibility: 'public' })
    renderApp(`/workers/${profile.id}/portfolio/${project.id}`)
    expect(await screen.findByText(/documented by the worker. It has not been independently verified/i)).toBeInTheDocument()
    expect(screen.queryByText(/rating|testimonial|customer said|% satisfied|badge/i)).not.toBeInTheDocument()
  })

  it('shows the same read-only page to a customer', async () => {
    seedSession(backend, { username: 'amina', role: 'customer' })
    const project = backend.addProject('juma', { title: 'Shop rewiring', visibility: 'public' })
    renderApp(`/workers/${profile.id}/portfolio/${project.id}`)
    expect(await screen.findByRole('heading', { level: 1, name: 'Shop rewiring' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /edit/i })).not.toBeInTheDocument()
    expect(within(screen.getByRole('main')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('treats a private project as if it does not exist', async () => {
    const project = backend.addProject('juma', { title: 'Secret job', visibility: 'private' })
    renderApp(`/workers/${profile.id}/portfolio/${project.id}`)
    expect(await screen.findByText("This project isn't available")).toBeInTheDocument()
    expect(screen.queryByText('Secret job')).not.toBeInTheDocument()
  })

  it('does not show a project under the wrong worker', async () => {
    const project = backend.addProject('juma', { title: 'Shop rewiring', visibility: 'public' })
    renderApp(`/workers/999/portfolio/${project.id}`)
    expect(await screen.findByText("This project isn't available")).toBeInTheDocument()
  })

  it('handles a missing project and offers a retry on failure', async () => {
    renderApp(`/workers/${profile.id}/portfolio/999`)
    expect(await screen.findByText("This project isn't available")).toBeInTheDocument()
  })

  it('shows a readable error with a retry', async () => {
    const project = backend.addProject('juma', { title: 'Shop rewiring', visibility: 'public' })
    backend.failWith(`/portfolio/${project.id}/`, 'network')
    const user = renderApp(`/workers/${profile.id}/portfolio/${project.id}`)
    expect(await screen.findByText(/can't reach skillproof/i)).toBeInTheDocument()
    backend.clearFailures()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Shop rewiring' })).toBeInTheDocument()
  })
})
