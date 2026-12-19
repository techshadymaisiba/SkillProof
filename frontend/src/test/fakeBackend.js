import { AxiosError } from 'axios'

import { api, publicApi } from '../api/client.js'

/**
 * An in-memory stand-in for the Django API, used only by the tests. It follows
 * the response shapes of backend/accounts (verified against the real code):
 *   register -> 201 user, login -> { access, refresh }, refresh -> { access },
 *   me -> user, DRF-style error bodies.
 */
export function createFakeBackend() {
  const users = new Map()
  const state = {
    calls: [],
    validAccess: new Set(),
    validRefresh: new Map(),
    counter: 0,
    forcedFailures: new Map(), // url -> 'network' | 429
    delays: new Map(), // url -> milliseconds
    saves: 0,
  }
  const profiles = new Map() // username -> profile
  const extraHandlers = [] // fakes for other API areas (see fakeJobs.js)
  let profileCounter = 0

  const publicUser = (u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    account_status: u.status,
    phone_number: '',
    location: '',
    profile_photo: null,
    date_joined: '2026-11-01T09:00:00+03:00',
  })

  function respond(config, status, data) {
    const response = { data, status, statusText: '', headers: {}, config }
    if (status < 400) return Promise.resolve(response)
    return Promise.reject(
      new AxiosError('Request failed', AxiosError.ERR_BAD_REQUEST, config, null, response),
    )
  }

  function addUser({ username, email = `${username}@example.com`, password = 'S3cure-Pass-9421', role = 'customer', status = 'active' }) {
    const user = { id: users.size + 1, username, email, password, role, status }
    users.set(username, user)
    return user
  }

  function issueTokens(user) {
    state.counter += 1
    const access = `access.${user.username}.${state.counter}`
    const refresh = `refresh.${user.username}`
    state.validAccess.add(access)
    state.validRefresh.set(refresh, user.username)
    return { access, refresh }
  }

  const authedUser = (auth) => {
    const token = auth?.replace('Bearer ', '')
    if (!token || !state.validAccess.has(token)) return null
    const user = users.get(token.split('.')[1])
    return user && user.status === 'active' ? user : null
  }


  const AVAILABILITY_LABELS = { available: 'Available', busy: 'Busy', unavailable: 'Unavailable' }
  const stamp = () => new Date(Date.UTC(2026, 11, 1, 10, 0, ++state.saves)).toISOString()

  const baseProfile = (p) => ({
    id: p.id,
    professional_name: p.professional_name,
    headline: p.headline,
    bio: p.bio,
    years_of_experience: p.years_of_experience,
    availability_status: p.availability_status,
    availability_label: AVAILABILITY_LABELS[p.availability_status],
    location: p.location,
    profile_photo: p.profile_photo,
  })
  // Nobody is reviewed unless a test says so: no rating, never an invented one.
  const publicProfile = (p) => ({
    ...baseProfile(p),
    skills: groupSkills(p.owner),
    rating_average: p.rating_average ?? null,
    rating_count: p.rating_count ?? 0,
  })
  const privateProfile = (p) => ({
    ...baseProfile(p),
    phone_number: p.phone_number,
    created_at: p.created_at,
    updated_at: p.updated_at,
  })

  // Same rules and messages as the Django serializer (backend/workers/serializers.py).
  function profileErrors(body, { partial }) {
    const errors = {}
    if ('professional_name' in body || !partial) {
      const name = (body.professional_name ?? '').trim()
      if (!name) errors.professional_name = [body.professional_name === undefined ? 'This field is required.' : 'This field may not be blank.']
      else if (name.length > 100) errors.professional_name = ['Ensure this field has no more than 100 characters.']
    }
    if ('years_of_experience' in body) {
      const years = Number(body.years_of_experience)
      if (!Number.isInteger(years)) errors.years_of_experience = ['A valid integer is required.']
      else if (years < 0) errors.years_of_experience = ['Ensure this value is greater than or equal to 0.']
      else if (years > 60) errors.years_of_experience = ['Ensure this value is less than or equal to 60.']
    }
    if ('availability_status' in body && !AVAILABILITY_LABELS[body.availability_status]) {
      errors.availability_status = [`"${body.availability_status}" is not a valid choice.`]
    }
    if (body.phone_number && !/^\+?\d{7,15}$/.test(body.phone_number.replace(/[\s\-().]/g, ''))) {
      errors.phone_number = ['Enter a valid phone number, for example +254 712 345 678.']
    }
    // Django opens the bytes with Pillow, so a file can be image-typed yet still be rejected.
    if (
      typeof File !== 'undefined' &&
      body.profile_photo instanceof File &&
      (!body.profile_photo.type.startsWith('image/') || body.profile_photo.name.includes('corrupt'))
    ) {
      errors.profile_photo = ['Upload a valid image. The file you uploaded was either not an image or a corrupted image.']
    }
    return errors
  }

  function applyProfile(profile, body) {
    for (const field of ['professional_name', 'headline', 'bio', 'location', 'phone_number', 'availability_status']) {
      if (field in body) profile[field] = body[field]
    }
    if ('years_of_experience' in body) profile.years_of_experience = Number(body.years_of_experience)
    if ('profile_photo' in body) {
      profile.profile_photo =
        typeof File !== 'undefined' && body.profile_photo instanceof File
          ? `http://localhost/media/account_photos/${body.profile_photo.name}`
          : null
    }
    profile.updated_at = stamp()
    return profile
  }


  // ---- skills catalogue and a worker's own skills (same shapes as backend/skills and workers) ----
  const CATEGORIES = [
    { id: 1, name: 'Electrical Services', slug: 'electrical-services', description: 'Electrical work.' },
    { id: 2, name: 'Plumbing', slug: 'plumbing', description: 'Water and drainage.' },
    { id: 3, name: 'Appliance Repair', slug: 'appliance-repair', description: 'Household appliances.' },
  ]
  const SKILLS = [
    { id: 1, categoryId: 1, name: 'Electrical installation' },
    { id: 2, categoryId: 1, name: 'Wiring and rewiring' },
    { id: 3, categoryId: 1, name: 'Fault diagnosis' },
    { id: 4, categoryId: 2, name: 'Pipe installation' },
    { id: 5, categoryId: 2, name: 'Leak detection and repair' },
    { id: 6, categoryId: 3, name: 'Washing machine repair' },
    { id: 7, categoryId: 3, name: 'Refrigerator repair' },
  ]
  const LEVELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', expert: 'Expert' }
  const workerSkills = new Map() // username -> [{ id, skillId, experience_years, proficiency_level }]
  let workerSkillCounter = 0
  const brief = (c) => ({ id: c.id, name: c.name, slug: c.slug })

  const skillView = (row) => {
    const skill = SKILLS.find((x) => x.id === row.skillId)
    const category = CATEGORIES.find((c) => c.id === skill.categoryId)
    return {
      id: row.id,
      skill: { id: skill.id, name: skill.name, slug: skill.name.toLowerCase().replace(/\s+/g, '-') },
      category: brief(category),
      experience_years: row.experience_years,
      proficiency_level: row.proficiency_level,
      proficiency_label: LEVELS[row.proficiency_level] ?? '',
      created_at: '2026-12-01T10:00:00Z',
    }
  }
  const sortedViews = (username) =>
    (workerSkills.get(username) ?? [])
      .map(skillView)
      .sort((a, b) => a.category.name.localeCompare(b.category.name) || a.skill.name.localeCompare(b.skill.name))

  function groupSkills(username) {
    const groups = []
    for (const v of sortedViews(username)) {
      let group = groups.find((g) => g.category.id === v.category.id)
      if (!group) groups.push((group = { category: v.category, skills: [] }))
      group.skills.push({
        id: v.skill.id,
        name: v.skill.name,
        experience_years: v.experience_years,
        proficiency_level: v.proficiency_level,
        proficiency_label: v.proficiency_label,
      })
    }
    return groups
  }

  function addWorkerSkill(username, skillName, fields = {}) {
    const skill = SKILLS.find((x) => x.name === skillName)
    workerSkillCounter += 1
    const row = { id: workerSkillCounter, skillId: skill.id, experience_years: null, proficiency_level: '', ...fields }
    workerSkills.set(username, [...(workerSkills.get(username) ?? []), row])
    return row
  }

  function skillErrors(body) {
    const errors = {}
    if ('experience_years' in body && body.experience_years !== null) {
      const years = Number(body.experience_years)
      if (!Number.isInteger(years)) errors.experience_years = ['A valid integer is required.']
      else if (years < 0) errors.experience_years = ['Ensure this value is greater than or equal to 0.']
      else if (years > 60) errors.experience_years = ['Ensure this value is less than or equal to 60.']
    }
    if (body.proficiency_level && !LEVELS[body.proficiency_level]) {
      errors.proficiency_level = [`"${body.proficiency_level}" is not a valid choice.`]
    }
    return errors
  }

  function handleSkills(config, method, url, body, auth) {
    if (url === '/skills/categories/') return respond(config, 200, CATEGORIES)
    if (url === '/skills/') {
      const wanted = config.params?.category
      const rows = SKILLS.filter((x) => wanted === undefined || String(x.categoryId) === String(wanted))
      return respond(
        config,
        200,
        rows.map((x) => ({ id: x.id, name: x.name, slug: x.name.toLowerCase().replace(/\s+/g, '-'), description: '', category: brief(CATEGORIES.find((c) => c.id === x.categoryId)) })),
      )
    }

    // /workers/me/skills/ and /workers/me/skills/<id>/
    const user = authedUser(auth)
    if (!user) return respond(config, 401, { detail: 'Authentication credentials were not provided.' })
    if (user.role !== 'worker') return respond(config, 403, { detail: 'Only worker accounts can manage a professional profile.' })
    const detail = url.match(/^\/workers\/me\/skills\/(\d+)\/$/)

    if (!detail) {
      if (method === 'GET') return respond(config, 200, sortedViews(user.username))
      if (method === 'POST') {
        if (!profiles.get(user.username)) return respond(config, 404, { detail: 'Create your professional profile before adding skills.' })
        const errors = skillErrors(body)
        const skill = SKILLS.find((x) => x.id === Number(body.skill))
        if (body.skill === undefined) errors.skill = ['This field is required.']
        else if (!skill) errors.skill = [`Invalid pk "${body.skill}" - object does not exist.`]
        else if (body.category !== undefined && skill.categoryId !== Number(body.category)) {
          errors.skill = [`“${skill.name}” does not belong to the “${CATEGORIES.find((c) => c.id === Number(body.category)).name}” category.`]
        } else if ((workerSkills.get(user.username) ?? []).some((r) => r.skillId === skill.id)) {
          errors.skill = ['You have already added this skill.']
        }
        if (Object.keys(errors).length) return respond(config, 400, errors)
        const row = addWorkerSkill(user.username, skill.name, {
          experience_years: body.experience_years ?? null,
          proficiency_level: body.proficiency_level ?? '',
        })
        return respond(config, 201, skillView(row))
      }
      return respond(config, 405, { detail: `Method "${method}" not allowed.` })
    }

    const row = (workerSkills.get(user.username) ?? []).find((r) => r.id === Number(detail[1]))
    if (!row) return respond(config, 404, { detail: 'No WorkerSkill matches the given query.' })
    if (method === 'GET') return respond(config, 200, skillView(row))
    if (method === 'PATCH') {
      const errors = skillErrors(body)
      if (Object.keys(errors).length) return respond(config, 400, errors)
      if ('experience_years' in body) row.experience_years = body.experience_years
      if ('proficiency_level' in body) row.proficiency_level = body.proficiency_level
      return respond(config, 200, skillView(row))
    }
    if (method === 'DELETE') {
      workerSkills.set(user.username, workerSkills.get(user.username).filter((r) => r !== row))
      return respond(config, 204, undefined)
    }
    return respond(config, 405, { detail: `Method "${method}" not allowed.` })
  }

  // ---- portfolio (same shapes and rules as backend/portfolio) ----
  const projects = [] // { id, owner, ...fields, skillIds, images: [{ id, caption, display_order }] }
  let projectCounter = 0
  let imageCounter = 0
  const imageUrl = (id) => `http://localhost/api/portfolio/images/${id}/`
  const summary = (text) => (text.length > 200 ? `${text.slice(0, 199)}…` : text)
  const projectSkills = (p) => p.skillIds.map((id) => SKILLS.find((x) => x.id === id)).map((x) => ({
    id: x.id, name: x.name, category: brief(CATEGORIES.find((c) => c.id === x.categoryId)),
  }))
  const ownerCard = (p) => ({
    id: p.id, title: p.title, summary: summary(p.description), completion_date: p.completion_date,
    location: p.location, visibility: p.visibility, visibility_label: p.visibility === 'public' ? 'Public' : 'Private',
    cover_image: p.images[0] ? imageUrl(p.images[0].id) : null, image_count: p.images.length,
    skills: projectSkills(p), updated_at: '2026-12-01T10:00:00Z',
  })
  const ownerFull = (p) => ({
    ...ownerCard(p), description: p.description, problem_statement: p.problem_statement,
    solution_description: p.solution_description, created_at: '2026-12-01T10:00:00Z',
    images: p.images.map((i) => ({ id: i.id, url: imageUrl(i.id), caption: i.caption, display_order: i.display_order, uploaded_at: '2026-12-01T10:00:00Z' })),
  })
  const publicCard = (p) => {
    const c = ownerCard(p)
    return { id: c.id, title: c.title, summary: c.summary, completion_date: c.completion_date, location: c.location, cover_image: c.cover_image, skills: c.skills }
  }
  const publicFull = (p) => ({
    id: p.id, title: p.title, description: p.description, problem_statement: p.problem_statement,
    solution_description: p.solution_description, completion_date: p.completion_date, location: p.location,
    skills: projectSkills(p), images: p.images.map((i) => ({ id: i.id, url: imageUrl(i.id), caption: i.caption })),
    worker: { id: profiles.get(p.owner).id, professional_name: profiles.get(p.owner).professional_name },
  })
  const isPublic = (p) => p.visibility === 'public' && users.get(p.owner)?.status === 'active'

  function projectErrors(body, { partial, worker }) {
    const errors = {}
    const text = [['title', 120], ['description', 2000], ['problem_statement', 1500], ['solution_description', 1500]]
    for (const [field, max] of text) {
      if (field in body || !partial) {
        const value = (body[field] ?? '').trim()
        if (!value) errors[field] = [body[field] === undefined ? 'This field is required.' : 'This field may not be blank.']
        else if (value.length > max) errors[field] = [`Ensure this field has no more than ${max} characters.`]
      }
    }
    if ('completion_date' in body || !partial) {
      if (!body.completion_date) errors.completion_date = ['This field is required.']
      else if (body.completion_date > new Date().toISOString().slice(0, 10)) errors.completion_date = ['The completion date cannot be in the future.']
    }
    if (body.visibility && !['public', 'private'].includes(body.visibility)) errors.visibility = [`"${body.visibility}" is not a valid choice.`]
    if (body.skill_ids) {
      const mine = (workerSkills.get(worker) ?? []).map((r) => r.skillId)
      if (body.skill_ids.some((id) => !mine.includes(id))) errors.skill_ids = ['You can only link skills that are on your profile.']
    }
    return errors
  }

  function handlePortfolio(config, method, path, body, auth) {
    const imageFile = path.match(/^\/portfolio\/images\/(\d+)\/$/)
    if (imageFile) {
      const id = Number(imageFile[1])
      const owner = projects.find((p) => p.images.some((i) => i.id === id))
      if (!owner) return respond(config, 404, { detail: 'Not found.' })
      const user = auth ? authedUser(auth) : null
      if (!isPublic(owner) && !(user && user.username === owner.owner)) return respond(config, 404, { detail: 'Not found.' })
      return respond(config, 200, new Blob(['image-bytes'], { type: 'image/png' }))
    }
    const publicList = path.match(/^\/workers\/(\d+)\/portfolio\/$/)
    if (publicList) {
      if (method !== 'GET') return respond(config, 405, { detail: `Method "${method}" not allowed.` })
      const found = projects.filter((p) => isPublic(p) && profiles.get(p.owner)?.id === Number(publicList[1]))
      return respond(config, 200, found.map(publicCard))
    }
    const publicOne = path.match(/^\/portfolio\/(\d+)\/$/)
    if (publicOne) {
      if (method !== 'GET') return respond(config, 405, { detail: `Method "${method}" not allowed.` })
      const found = projects.find((p) => p.id === Number(publicOne[1]) && isPublic(p))
      return found ? respond(config, 200, publicFull(found)) : respond(config, 404, { detail: 'No PortfolioProject matches the given query.' })
    }

    // everything below is the signed-in worker's own portfolio
    const user = authedUser(auth)
    if (!user) return respond(config, 401, { detail: 'Authentication credentials were not provided.' })
    if (user.role !== 'worker') return respond(config, 403, { detail: 'Only worker accounts can manage a professional profile.' })
    const mine = projects.filter((p) => p.owner === user.username)

    if (path === '/workers/me/portfolio/') {
      if (method === 'GET') return respond(config, 200, mine.map(ownerCard))
      if (method === 'POST') {
        if (!profiles.get(user.username)) return respond(config, 404, { detail: 'Create your professional profile before adding projects.' })
        const errors = projectErrors(body, { partial: false, worker: user.username })
        if (Object.keys(errors).length) return respond(config, 400, errors)
        const project = addProject(user.username, { ...body, skillIds: body.skill_ids ?? [] })
        return respond(config, 201, ownerFull(project))
      }
    }
    const one = path.match(/^\/workers\/me\/portfolio\/(\d+)\/$/)
    if (one) {
      const project = mine.find((p) => p.id === Number(one[1]))
      if (!project) return respond(config, 404, { detail: 'No PortfolioProject matches the given query.' })
      if (method === 'GET') return respond(config, 200, ownerFull(project))
      if (method === 'PATCH') {
        const errors = projectErrors(body, { partial: true, worker: user.username })
        if (Object.keys(errors).length) return respond(config, 400, errors)
        const { skill_ids: skillIds, ...fields } = body
        Object.assign(project, fields)
        if (skillIds) project.skillIds = skillIds
        return respond(config, 200, ownerFull(project))
      }
      if (method === 'DELETE') {
        projects.splice(projects.indexOf(project), 1)
        return respond(config, 204, undefined)
      }
    }
    const upload = path.match(/^\/workers\/me\/portfolio\/(\d+)\/images\/$/)
    if (upload && method === 'POST') {
      const project = mine.find((p) => p.id === Number(upload[1]))
      if (!project) return respond(config, 404, { detail: 'No PortfolioProject matches the given query.' })
      const file = body.image
      if (!(file instanceof File) || !file.type.startsWith('image/') || file.name.includes('corrupt')) {
        return respond(config, 400, { image: ['That file is not a readable image.'] })
      }
      if (project.images.length >= 8) return respond(config, 400, { image: ['A project can have at most 8 photographs.'] })
      imageCounter += 1
      const image = { id: imageCounter, caption: body.caption ?? '', display_order: project.images.length }
      project.images.push(image)
      return respond(config, 201, { id: image.id, url: imageUrl(image.id), caption: image.caption, display_order: image.display_order, uploaded_at: '2026-12-01T10:00:00Z' })
    }
    const imageOne = path.match(/^\/workers\/me\/portfolio\/(\d+)\/images\/(\d+)\/$/)
    if (imageOne) {
      const project = mine.find((p) => p.id === Number(imageOne[1]))
      const image = project?.images.find((i) => i.id === Number(imageOne[2]))
      if (!image) return respond(config, 404, { detail: 'Not found.' })
      if (method === 'PATCH') {
        Object.assign(image, body)
        return respond(config, 200, { id: image.id, url: imageUrl(image.id), caption: image.caption, display_order: image.display_order, uploaded_at: '2026-12-01T10:00:00Z' })
      }
      if (method === 'DELETE') {
        project.images.splice(project.images.indexOf(image), 1)
        return respond(config, 204, undefined)
      }
    }
    return respond(config, 405, { detail: `Method "${method}" not allowed.` })
  }

  function addProject(username, fields = {}) {
    projectCounter += 1
    const project = {
      id: projectCounter,
      owner: username,
      title: 'A project',
      description: 'What was done.',
      problem_statement: 'The problem.',
      solution_description: 'The solution.',
      completion_date: '2026-03-01',
      location: '',
      visibility: 'private',
      skillIds: [],
      images: [],
      ...fields,
    }
    projects.push(project)
    return project
  }
  function addProjectImage(project, caption = '') {
    imageCounter += 1
    project.images.push({ id: imageCounter, caption, display_order: project.images.length })
    return imageCounter
  }

  function handleWorkers(config, method, target, body, auth) {
    if (target !== 'me') {
      // Public, read-only.
      if (method !== 'GET') return respond(config, 405, { detail: `Method "${method}" not allowed.` })
      const owner = [...profiles.entries()].find(([, p]) => String(p.id) === target)
      const account = owner && users.get(owner[0])
      if (!account || account.status !== 'active') return respond(config, 404, { detail: 'No WorkerProfile matches the given query.' })
      return respond(config, 200, publicProfile(owner[1]))
    }

    const user = authedUser(auth)
    if (!user) return respond(config, 401, { detail: 'Authentication credentials were not provided.' })
    if (user.role !== 'worker') {
      return respond(config, 403, { detail: 'Only worker accounts can manage a professional profile.' })
    }
    const existing = profiles.get(user.username)

    if (method === 'GET') {
      return existing
        ? respond(config, 200, privateProfile(existing))
        : respond(config, 404, { detail: "You haven't created your professional profile yet." })
    }
    if (method === 'POST') {
      if (existing) return respond(config, 409, { detail: 'You already have a professional profile. Update it instead.' })
      const errors = profileErrors(body, { partial: false })
      if (Object.keys(errors).length) return respond(config, 400, errors)
      const profile = addProfile(user.username, {})
      applyProfile(profile, body)
      return respond(config, 201, privateProfile(profile))
    }
    if (method === 'PATCH' || method === 'PUT') {
      if (!existing) return respond(config, 404, { detail: "You haven't created your professional profile yet." })
      const errors = profileErrors(body, { partial: method === 'PATCH' })
      if (Object.keys(errors).length) return respond(config, 400, errors)
      return respond(config, 200, privateProfile(applyProfile(existing, body)))
    }
    return respond(config, 405, { detail: `Method "${method}" not allowed.` })
  }

  function addProfile(username, fields = {}) {
    profileCounter += 1
    const profile = {
      id: profileCounter,
      owner: username,
      professional_name: `${username} Works`,
      headline: '',
      bio: '',
      years_of_experience: 0,
      availability_status: 'available',
      location: '',
      phone_number: '',
      profile_photo: null,
      created_at: stamp(),
      updated_at: stamp(),
      ...fields,
    }
    profiles.set(username, profile)
    return profile
  }

  async function adapter(config) {
    const method = config.method.toUpperCase()
    const url = config.url
    const isForm = typeof FormData !== 'undefined' && config.data instanceof FormData
    const body = isForm ? Object.fromEntries(config.data.entries()) : config.data ? JSON.parse(config.data) : {}
    const auth = config.headers?.get?.('Authorization') ?? config.headers?.Authorization
    state.calls.push({ method, url, body, auth })

    const wait = state.delays.get(url)
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait))

    const forced = state.forcedFailures.get(url)
    if (forced === 'network') {
      throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
    }
    if (forced === 429) {
      return respond(config, 429, { detail: 'Request was throttled. Expected available in 40 seconds.' })
    }

    if (method === 'POST' && url === '/auth/register/') {
      const errors = {}
      if (!['worker', 'customer'].includes(body.role)) {
        errors.role = [body.role ? `"${body.role}" is not a valid choice.` : 'This field is required.']
      }
      if (!body.username) errors.username = ['This field is required.']
      else if (users.has(body.username)) errors.username = ['A user with that username already exists.']
      if (!body.email) errors.email = ['This field is required.']
      else if ([...users.values()].some((u) => u.email.toLowerCase() === body.email.toLowerCase())) {
        errors.email = ['A user with this email already exists.']
      }
      if (!body.password) errors.password = ['This field is required.']
      else if (body.password.length < 8) {
        errors.password = ['This password is too short. It must contain at least 8 characters.']
      }
      if (Object.keys(errors).length) return respond(config, 400, errors)
      return respond(config, 201, publicUser(addUser(body)))
    }

    if (method === 'POST' && url === '/auth/login/') {
      const user = users.get(body.username)
      if (!user || user.password !== body.password || user.status !== 'active') {
        return respond(config, 401, { detail: 'No active account found with the given credentials' })
      }
      return respond(config, 200, issueTokens(user))
    }

    if (method === 'POST' && url === '/auth/refresh/') {
      const username = state.validRefresh.get(body.refresh)
      const user = username && users.get(username)
      if (!user || user.status !== 'active') {
        return respond(config, 401, { detail: 'Token is invalid or expired', code: 'token_not_valid' })
      }
      state.counter += 1
      const access = `access.${user.username}.${state.counter}`
      state.validAccess.add(access)
      return respond(config, 200, { access })
    }

    if (method === 'GET' && url === '/auth/me/') {
      const user = authedUser(auth)
      if (!user) return respond(config, 401, { detail: 'Authentication credentials were not provided.' })
      return respond(config, 200, publicUser(user))
    }

    const apiPath = url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/api/, '')
    if (/^\/(workers\/(me|\d+)\/portfolio|portfolio)\//.test(apiPath)) {
      return handlePortfolio(config, method, apiPath, body, auth)
    }
    if (url === '/skills/categories/' || url === '/skills/' || url.startsWith('/workers/me/skills/')) {
      return handleSkills(config, method, url, body, auth)
    }

    // Public reviews of a worker: empty unless a test registers its own handler first.
    const reviews = apiPath.match(/^\/workers\/(\d+)\/reviews\/$/)
    if (reviews) {
      for (const handler of extraHandlers) {
        const result = handler(config, method, apiPath, body, auth)
        if (result) return result
      }
      const owner = [...profiles.values()].find((p) => String(p.id) === reviews[1])
      if (!owner) return respond(config, 404, { detail: 'Worker not found.' })
      return respond(config, 200, { count: 0, next: null, previous: null, results: [] })
    }

    const workers = url.match(/^\/workers\/(me|\d+)\/$/)
    if (workers) return handleWorkers(config, method, workers[1], body, auth)

    for (const handler of extraHandlers) {
      const result = handler(config, method, apiPath, body, auth)
      if (result) return result
    }

    return respond(config, 404, { detail: 'Not found.' })
  }

  api.defaults.adapter = adapter
  publicApi.defaults.adapter = adapter

  return {
    state,
    /** Register a fake for another part of the API: (config, method, apiPath, body, auth) => response | null. */
    addHandler: (handler) => extraHandlers.push(handler),
    respond,
    authedUser,
    SKILLS,
    CATEGORIES,
    addUser,
    users,
    /** Simulate a user who signed in earlier: returns their tokens. */
    signInAs: (spec) => {
      const user = users.get(spec.username) ?? addUser(spec)
      return issueTokens(user)
    },
    expireAccessTokens: () => state.validAccess.clear(),
    revokeRefreshTokens: () => state.validRefresh.clear(),
    suspend: (username) => {
      users.get(username).status = 'suspended'
    },
    failWith: (url, kind) => state.forcedFailures.set(url, kind),
    clearFailures: () => state.forcedFailures.clear(),
    delay: (url, ms) => state.delays.set(url, ms),
    addProfile,
    profiles,
    addWorkerSkill,
    workerSkills,
    addProject,
    addProjectImage,
    projects,
    callsTo: (url) => state.calls.filter((c) => c.url === url),
  }
}
