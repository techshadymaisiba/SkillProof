import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { createFakeBackend } from '../test/fakeBackend.js'
import { renderApp, seedSession } from '../test/helpers.jsx'

let backend

beforeEach(() => {
  backend = createFakeBackend()
})

const skillCalls = (method) => backend.callsTo('/workers/me/skills/').filter((c) => c.method === method)
const detailCalls = (method) => backend.state.calls.filter((c) => /^\/workers\/me\/skills\/\d+\/$/.test(c.url) && c.method === method)

function workerWithProfile() {
  seedSession(backend, { username: 'juma', role: 'worker' })
  return backend.addProfile('juma', { professional_name: 'Juma Electrical' })
}

async function openAddForm() {
  const form = await screen.findByRole('form', { name: 'Add a skill' })
  return { form, within: within(form) }
}

async function pickSkill(user, category, skill) {
  const { within: add } = await openAddForm()
  await user.selectOptions(add.getByLabelText('Category'), category)
  await user.click(await add.findByRole('radio', { name: new RegExp(skill, 'i') }))
}

describe('worker skills: before a profile exists', () => {
  it('invites the worker to create the profile first and loads nothing', async () => {
    seedSession(backend, { username: 'juma', role: 'worker' })
    renderApp('/profile')

    expect(await screen.findByText(/add your skills and specializations here/i)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /skills & specializations/i })).not.toBeInTheDocument()
    expect(backend.callsTo('/skills/categories/')).toHaveLength(0)
    expect(backend.callsTo('/workers/me/skills/')).toHaveLength(0)
  })
})

describe('worker skills: browsing', () => {
  it('shows the section with an empty state and every category', async () => {
    workerWithProfile()
    renderApp('/profile')

    expect(await screen.findByText(/you haven't added any skills yet/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /skills & specializations/i })).toBeInTheDocument()
    const select = screen.getByLabelText('Category')
    const options = within(select).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Choose a category…', 'Electrical Services', 'Plumbing', 'Appliance Repair'])
  })

  it('lists only the skills of the chosen category', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    const { within: add } = await openAddForm()
    await user.selectOptions(add.getByLabelText('Category'), 'Plumbing')

    expect(await add.findByRole('radio', { name: /pipe installation/i })).toBeInTheDocument()
    expect(add.getByRole('radio', { name: /leak detection/i })).toBeInTheDocument()
    expect(add.queryByRole('radio', { name: /wiring/i })).not.toBeInTheDocument()
    // Nothing is chosen yet, so the optional details and the button are not offered.
    expect(add.queryByLabelText('Level')).not.toBeInTheDocument()
    expect(add.getByRole('button', { name: 'Add skill' })).toBeDisabled()
  })
})

describe('worker skills: adding', () => {
  it('adds a skill with optional experience and proficiency', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    await pickSkill(user, 'Electrical Services', 'Electrical installation')
    const { within: add } = await openAddForm()
    await user.type(add.getByLabelText('Years of experience'), '5')
    await user.selectOptions(add.getByLabelText('Level'), 'Advanced')
    await user.click(add.getByRole('button', { name: 'Add skill' }))

    expect(await screen.findByText(/added “electrical installation”/i)).toBeInTheDocument()
    expect(skillCalls('POST')).toHaveLength(1)
    expect(skillCalls('POST')[0].body).toEqual({ skill: 1, category: 1, experience_years: 5, proficiency_level: 'advanced' })

    const group = screen.getByRole('heading', { level: 4, name: 'Electrical Services' }).closest('.sp-skill-group')
    expect(within(group).getByText('Electrical installation')).toBeInTheDocument()
    expect(within(group).getByText('Advanced · 5 years')).toBeInTheDocument()
  })

  it('sends no experience or level when they are left blank', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    await pickSkill(user, 'Electrical Services', 'Wiring')
    const { within: add } = await openAddForm()
    await user.click(add.getByRole('button', { name: 'Add skill' }))

    expect(await screen.findByText(/added “wiring and rewiring”/i)).toBeInTheDocument()
    expect(skillCalls('POST')[0].body).toEqual({ skill: 2, category: 1 })
  })

  it('adds several skills, grouped by category, keeping the category open', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    await pickSkill(user, 'Electrical Services', 'Fault diagnosis')
    await user.click((await openAddForm()).within.getByRole('button', { name: 'Add skill' }))
    await screen.findByText(/added “fault diagnosis”/i)

    // The category is still chosen, so the next skill is one click away.
    expect((await openAddForm()).within.getByLabelText('Category')).toHaveValue('1')
    await user.click((await openAddForm()).within.getByRole('radio', { name: /wiring/i }))
    await user.click((await openAddForm()).within.getByRole('button', { name: 'Add skill' }))
    await screen.findByText(/added “wiring and rewiring”/i)

    await pickSkill(user, 'Plumbing', 'Pipe installation')
    await user.click((await openAddForm()).within.getByRole('button', { name: 'Add skill' }))
    await screen.findByText(/added “pipe installation”/i)

    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    expect(headings).toEqual(['Electrical Services', 'Plumbing'])
    const electrical = screen.getByRole('heading', { level: 4, name: 'Electrical Services' }).closest('.sp-skill-group')
    expect(within(electrical).getAllByRole('listitem').map((li) => li.querySelector('.sp-skill-name').textContent)).toEqual([
      'Fault diagnosis',
      'Wiring and rewiring',
    ])
  })

  it('does not offer a skill that has already been added', async () => {
    workerWithProfile()
    backend.addWorkerSkill('juma', 'Fault diagnosis')
    const user = renderApp('/profile')
    const { within: add } = await openAddForm()
    await user.selectOptions(add.getByLabelText('Category'), 'Electrical Services')

    const taken = await add.findByRole('radio', { name: /fault diagnosis/i })
    expect(taken).toBeDisabled()
    expect(add.getByText(/already added/i)).toBeInTheDocument()
    expect(add.getByRole('radio', { name: /wiring/i })).toBeEnabled()
  })

  it('says so when every skill in a category has been added', async () => {
    workerWithProfile()
    for (const name of ['Pipe installation', 'Leak detection and repair']) backend.addWorkerSkill('juma', name)
    const user = renderApp('/profile')
    const { within: add } = await openAddForm()
    await user.selectOptions(add.getByLabelText('Category'), 'Plumbing')
    expect(await add.findByText(/added every skill in this category/i)).toBeInTheDocument()
  })

  it('shows the backend message if the skill was added elsewhere in the meantime', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    await pickSkill(user, 'Electrical Services', 'Fault diagnosis')
    backend.addWorkerSkill('juma', 'Fault diagnosis') // e.g. added from another tab
    await user.click((await openAddForm()).within.getByRole('button', { name: 'Add skill' }))

    expect(await screen.findByText('You have already added this skill.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/fix the highlighted fields/i)
  })

  it('checks the experience before sending', async () => {
    workerWithProfile()
    const user = renderApp('/profile')
    await pickSkill(user, 'Electrical Services', 'Wiring')
    const { within: add } = await openAddForm()
    const years = add.getByLabelText('Years of experience')

    await user.type(years, '-1')
    await user.click(add.getByRole('button', { name: 'Add skill' }))
    expect(await screen.findByText(/whole number of years/i)).toBeInTheDocument()

    await user.clear(years)
    await user.type(years, '61')
    await user.click(add.getByRole('button', { name: 'Add skill' }))
    expect(await screen.findByText('Enter a number from 0 to 60.')).toBeInTheDocument()
    expect(skillCalls('POST')).toHaveLength(0)
  })
})

describe('worker skills: editing and removing', () => {
  beforeEach(() => {
    workerWithProfile()
    backend.addWorkerSkill('juma', 'Fault diagnosis', { experience_years: 2, proficiency_level: 'beginner' })
    backend.addWorkerSkill('juma', 'Pipe installation')
  })

  it('shows saved skills grouped by category after a fresh load', async () => {
    renderApp('/profile')
    expect(await screen.findByRole('heading', { level: 4, name: 'Electrical Services' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 4, name: 'Plumbing' })).toBeInTheDocument()
    expect(screen.getByText('Beginner · 2 years')).toBeInTheDocument()
  })

  it('edits experience and proficiency', async () => {
    const user = renderApp('/profile')
    await user.click(await screen.findByRole('button', { name: 'Edit Fault diagnosis' }))
    const edit = within(screen.getByRole('form', { name: 'Edit Fault diagnosis' }))

    expect(edit.getByLabelText('Years of experience')).toHaveValue(2)
    expect(edit.getByLabelText('Level')).toHaveValue('beginner')
    await user.clear(edit.getByLabelText('Years of experience'))
    await user.type(edit.getByLabelText('Years of experience'), '8')
    await user.selectOptions(edit.getByLabelText('Level'), 'Expert')
    await user.click(edit.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText(/updated “fault diagnosis”/i)).toBeInTheDocument()
    expect(detailCalls('PATCH')[0].body).toEqual({ experience_years: 8, proficiency_level: 'expert' })
    expect(screen.getByText('Expert · 8 years')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Edit Fault diagnosis' })).not.toBeInTheDocument()
  })

  it('can clear the optional details', async () => {
    const user = renderApp('/profile')
    await user.click(await screen.findByRole('button', { name: 'Edit Fault diagnosis' }))
    const edit = within(screen.getByRole('form', { name: 'Edit Fault diagnosis' }))
    await user.clear(edit.getByLabelText('Years of experience'))
    await user.selectOptions(edit.getByLabelText('Level'), 'Not specified')
    await user.click(edit.getByRole('button', { name: 'Save' }))

    await screen.findByText(/updated “fault diagnosis”/i)
    expect(detailCalls('PATCH')[0].body).toEqual({ experience_years: null, proficiency_level: '' })
    expect(screen.queryByText(/beginner/i)).not.toBeInTheDocument()
  })

  it('leaves everything alone when an edit is cancelled', async () => {
    const user = renderApp('/profile')
    await user.click(await screen.findByRole('button', { name: 'Edit Fault diagnosis' }))
    await user.click(within(screen.getByRole('form', { name: 'Edit Fault diagnosis' })).getByRole('button', { name: 'Cancel' }))
    expect(detailCalls('PATCH')).toHaveLength(0)
    expect(screen.getByText('Beginner · 2 years')).toBeInTheDocument()
  })

  it('checks edited experience before sending', async () => {
    const user = renderApp('/profile')
    await user.click(await screen.findByRole('button', { name: 'Edit Fault diagnosis' }))
    const edit = within(screen.getByRole('form', { name: 'Edit Fault diagnosis' }))
    await user.clear(edit.getByLabelText('Years of experience'))
    await user.type(edit.getByLabelText('Years of experience'), '-4')
    await user.click(edit.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/whole number of years/i)).toBeInTheDocument()
    expect(detailCalls('PATCH')).toHaveLength(0)
  })

  it('asks for confirmation before removing, and removing frees the skill to be added again', async () => {
    const user = renderApp('/profile')
    await user.click(await screen.findByRole('button', { name: 'Remove Pipe installation' }))

    const confirm = screen.getByRole('group', { name: /remove pipe installation/i })
    expect(detailCalls('DELETE')).toHaveLength(0)
    await user.click(within(confirm).getByRole('button', { name: 'Keep it' }))
    expect(screen.getByText('Pipe installation')).toBeInTheDocument()
    expect(detailCalls('DELETE')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Remove Pipe installation' }))
    await user.click(screen.getByRole('button', { name: 'Yes, remove it' }))

    expect(await screen.findByText(/removed “pipe installation”/i)).toBeInTheDocument()
    expect(detailCalls('DELETE')).toHaveLength(1)
    expect(screen.queryByRole('heading', { level: 4, name: 'Plumbing' })).not.toBeInTheDocument()

    const add = within(screen.getByRole('form', { name: 'Add a skill' }))
    await user.selectOptions(add.getByLabelText('Category'), 'Plumbing')
    expect(await add.findByRole('radio', { name: /pipe installation/i })).toBeEnabled()
  })
})

describe('worker skills: loading, errors and access', () => {
  it('shows a loading state', async () => {
    workerWithProfile()
    backend.delay('/workers/me/skills/', 200)
    renderApp('/profile')
    expect(await screen.findByText('Loading your skills…')).toBeInTheDocument()
    expect(await screen.findByRole('form', { name: 'Add a skill' })).toBeInTheDocument()
  })

  it('shows a readable error with a retry', async () => {
    workerWithProfile()
    backend.failWith('/workers/me/skills/', 'network')
    const user = renderApp('/profile')
    const alert = await screen.findByText(/can't reach skillproof/i)
    expect(alert).toBeInTheDocument()
    backend.clearFailures()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('form', { name: 'Add a skill' })).toBeInTheDocument()
  })

  it('gives a customer no way to manage skills', async () => {
    seedSession(backend, { username: 'amina', role: 'customer' })
    renderApp('/profile')
    expect(await screen.findByText(/isn't available for your account/i)).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Add a skill' })).not.toBeInTheDocument()
    expect(backend.callsTo('/workers/me/skills/')).toHaveLength(0)
  })
})

describe('public worker profile: skills', () => {
  beforeEach(() => {
    backend.addUser({ username: 'juma', role: 'worker' })
    backend.addProfile('juma', { professional_name: 'Juma Electrical' })
    backend.addWorkerSkill('juma', 'Wiring and rewiring', { experience_years: 8, proficiency_level: 'expert' })
    backend.addWorkerSkill('juma', 'Fault diagnosis')
    backend.addWorkerSkill('juma', 'Refrigerator repair', { proficiency_level: 'intermediate' })
  })

  it('lists the skills grouped by category, with only what the worker entered', async () => {
    renderApp('/workers/1')
    expect(await screen.findByRole('heading', { level: 2, name: /skills & specializations/i })).toBeInTheDocument()

    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['Appliance Repair', 'Electrical Services'])
    const electrical = screen.getByRole('heading', { level: 3, name: 'Electrical Services' }).closest('.sp-skill-group')
    expect(within(electrical).getAllByRole('listitem').map((li) => li.querySelector('.sp-skill-name').textContent)).toEqual([
      'Fault diagnosis',
      'Wiring and rewiring',
    ])
    expect(within(electrical).getByText('Expert · 8 years')).toBeInTheDocument()
    const appliance = screen.getByRole('heading', { level: 3, name: 'Appliance Repair' }).closest('.sp-skill-group')
    expect(within(appliance).getByText('Intermediate')).toBeInTheDocument()
  })

  it('does not show categories the worker has no skills in', async () => {
    renderApp('/workers/1')
    await screen.findByRole('heading', { level: 3, name: 'Electrical Services' })
    expect(screen.queryByRole('heading', { name: 'Plumbing' })).not.toBeInTheDocument()
  })

  it('says the details are self-reported and shows no invented reputation', async () => {
    renderApp('/workers/1')
    expect(await screen.findByText(/described by the worker and have not been independently verified/i)).toBeInTheDocument()
    // Reviews are a real feature now, so the words appear; an invented reputation must not.
    expect(await screen.findByText('No reviews yet.')).toBeInTheDocument()
    expect(screen.getByText('No ratings yet.')).toBeInTheDocument()
    expect(document.querySelector('.sp-stars')).toBeNull()
    expect(screen.queryByText(/certified|verified badge|%/i)).not.toBeInTheDocument()
  })

  it('shows no editing controls to a signed-out visitor', async () => {
    renderApp('/workers/1')
    await screen.findByRole('heading', { level: 3, name: 'Electrical Services' })
    expect(screen.queryByRole('button', { name: /add skill|edit|remove/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Add a skill' })).not.toBeInTheDocument()
  })

  it('shows the same read-only list to a customer', async () => {
    seedSession(backend, { username: 'amina', role: 'customer' })
    renderApp('/workers/1')
    expect(await screen.findByRole('heading', { level: 3, name: 'Electrical Services' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add skill|edit|remove/i })).not.toBeInTheDocument()
    expect(backend.callsTo('/workers/me/skills/')).toHaveLength(0)
  })

  it('says so when a worker has listed no skills', async () => {
    backend.addUser({ username: 'otieno', role: 'worker' })
    backend.addProfile('otieno', { professional_name: 'Otieno Plumbing' }) // a profile with no skills
    renderApp('/workers/2')
    expect(await screen.findByText(/hasn't listed any skills yet/i)).toBeInTheDocument()
    expect(screen.queryByText(/described by the worker/i)).not.toBeInTheDocument()
  })
})
