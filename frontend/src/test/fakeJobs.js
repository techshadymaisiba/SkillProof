/**
 * An in-memory stand-in for backend/jobs, used only by the tests. It follows the
 * response shapes and rules of the real serializers and services (visibility,
 * skill matching, one active response per worker, one accepted response).
 */
const STATUS = { open: 'Open', pending: 'Pending', accepted: 'Accepted', awaiting_confirmation: 'Awaiting confirmation', declined: 'Declined', cancelled: 'Cancelled', completed: 'Completed' }
const CSTATUS = { submitted: 'Awaiting the customer', confirmed: 'Confirmed by the customer', rejected: 'Rejected by the customer' }
const RSTATUS = { pending: 'Pending', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' }
const LIVE = ['open', 'pending']

export function installFakeJobs(backend) {
  const { respond, authedUser, SKILLS, CATEGORIES, profiles, workerSkills, users } = backend
  const jobs = []
  const responses = []
  let jobCounter = 0
  let responseCounter = 0
  let imageCounter = 0

  const profileOf = (username) => profiles.get(username)
  const profileById = (id) => [...profiles.values()].find((p) => p.id === Number(id))
  const hasSkill = (username, skillId) => (workerSkills.get(username) ?? []).some((r) => r.skillId === skillId)
  const brief = (p) => (p ? { id: p.id, professional_name: p.professional_name, headline: p.headline } : null)
  const skillBrief = (id) => {
    const skill = SKILLS.find((x) => x.id === id)
    return { id: skill.id, name: skill.name, category: CATEGORIES.find((c) => c.id === skill.categoryId).name }
  }

  function addJob(customer, fields = {}) {
    jobCounter += 1
    const job = {
      id: jobCounter,
      customer,
      title: 'Fix faulty wiring',
      description: 'Kitchen sockets trip the breaker.',
      skillId: SKILLS.find((x) => x.name === 'Wiring and rewiring')?.id ?? SKILLS[0].id,
      location: 'Nairobi',
      preferred_date: null,
      budget_min: null,
      budget_max: null,
      request_type: 'open',
      status: 'open',
      assignedTo: null, // worker username
      images: [],
      completions: [],
      review: null,
      completed_at: null,
      created_at: '2026-12-01T10:00:00Z',
      ...fields,
    }
    jobs.push(job)
    return job
  }

  function addResponse(job, workerUsername, fields = {}) {
    responseCounter += 1
    const response = {
      id: responseCounter,
      jobId: job.id,
      worker: workerUsername,
      message: 'I can help with this.',
      proposed_price: null,
      estimated_completion_days: null,
      status: 'pending',
      created_at: '2026-12-02T10:00:00Z',
      ...fields,
    }
    responses.push(response)
    return response
  }

  const responseView = (r) => ({
    id: r.id,
    job_request: r.jobId,
    worker: brief(profileOf(r.worker)),
    message: r.message,
    proposed_price: r.proposed_price,
    estimated_completion_days: r.estimated_completion_days,
    status: r.status,
    status_label: RSTATUS[r.status],
    created_at: r.created_at,
    updated_at: r.created_at,
  })

  const imageViews = (job) =>
    job.images.map((i) => ({ id: i.id, url: `/api/jobs/images/${i.id}/file/`, caption: i.caption, uploaded_at: '2026-12-01T10:00:00Z' }))

  const listView = (job) => ({
    id: job.id,
    title: job.title,
    skill: skillBrief(job.skillId),
    location: job.location,
    preferred_date: job.preferred_date,
    budget_min: job.budget_min,
    budget_max: job.budget_max,
    request_type: job.request_type,
    type_label: job.request_type === 'direct' ? 'Direct' : 'Open',
    status: job.status,
    status_label: STATUS[job.status],
    created_at: job.created_at,
  })

  const customerList = (job) => ({
    ...listView(job),
    assigned_worker: brief(profileOf(job.assignedTo)),
    response_count: responses.filter((r) => r.jobId === job.id && ['pending', 'accepted'].includes(r.status)).length,
  })
  const completionViews = (job) =>
    [...job.completions].reverse().map((c) => ({
      id: c.id, description: c.description, status: c.status, status_label: CSTATUS[c.status],
      submitted_at: c.submitted_at, responded_at: c.responded_at ?? null, rejection_reason: c.rejection_reason ?? '', images: [],
    }))
  const reviewView = (job) =>
    job.review && {
      id: job.review.id, rating: job.review.rating, comment: job.review.comment,
      reviewer_name: 'Customer', skill: skillBrief(job.skillId).name, created_at: '2026-12-10T10:00:00Z', updated_at: '2026-12-10T10:00:00Z',
    }
  const customerDetail = (job) => ({
    ...customerList(job),
    description: job.description,
    images: imageViews(job),
    can_edit: LIVE.includes(job.status),
    can_cancel: LIVE.includes(job.status),
    completions: completionViews(job),
    review: reviewView(job),
    can_review: job.status === 'completed' && !job.review,
    completed_at: job.completed_at,
    updated_at: job.created_at,
  })

  const visibleToWorker = (job, user) => {
    const owner = users.get(job.customer)
    if (owner?.status !== 'active') return false
    return (
      (job.request_type === 'open' && job.status === 'open' && hasSkill(user.username, job.skillId)) ||
      job.assignedTo === user.username ||
      responses.some((r) => r.jobId === job.id && r.worker === user.username)
    )
  }
  const mine = (job, user) => responses.filter((r) => r.jobId === job.id && r.worker === user.username)
  const workerList = (job, user) => ({ ...listView(job), my_response_status: mine(job, user)[0]?.status ?? null })
  const workerDetail = (job, user) => ({
    ...workerList(job, user),
    description: job.description,
    images: imageViews(job),
    my_response: mine(job, user)[0] ? responseView(mine(job, user)[0]) : null,
    can_respond: LIVE.includes(job.status) && mine(job, user).length === 0,
    is_assigned_to_me: job.assignedTo === user.username,
    can_submit_completion: job.assignedTo === user.username && job.status === 'accepted',
    completions: job.assignedTo === user.username ? completionViews(job) : [],
    review: job.assignedTo === user.username ? reviewView(job) : null,
    completed_at: job.completed_at,
  })

  const conflict = (config, detail) => respond(config, 409, { detail })
  const notFound = (config, detail = 'Request not found.') => respond(config, 404, { detail })

  function handler(config, method, path, body, auth) {
    if (!path.startsWith('/jobs/')) return null
    const user = authedUser(auth)
    if (!user) return respond(config, 401, { detail: 'Authentication credentials were not provided.' })
    const isCustomer = user.role === 'customer'
    const isWorker = user.role === 'worker'

    const imageFile = path.match(/^\/jobs\/images\/(\d+)\/file\/$/)
    if (imageFile) return respond(config, 200, new Blob(['image-bytes'], { type: 'image/png' }))

    // ----- lists
    if (path === '/jobs/my-requests/') {
      if (!isCustomer) return respond(config, 403, { detail: 'Only customer accounts can create and manage job requests.' })
      return respond(config, 200, jobs.filter((j) => j.customer === user.username).map(customerList))
    }
    const workerLists = { '/jobs/available/': 'available', '/jobs/assigned-to-me/': 'sent' }
    if (workerLists[path]) {
      if (!isWorker) return respond(config, 403, { detail: 'Only worker accounts can do this.' })
      if (!profileOf(user.username)) return notFound(config, 'Create your professional profile before working with requests.')
      const rows = jobs.filter((j) =>
        workerLists[path] === 'available'
          ? j.request_type === 'open' && j.status === 'open' && hasSkill(user.username, j.skillId) && users.get(j.customer)?.status === 'active'
          : j.request_type === 'direct' && j.assignedTo === user.username,
      )
      return respond(config, 200, rows.map((j) => workerList(j, user)))
    }
    if (path === '/jobs/my-responses/') {
      if (!isWorker) return respond(config, 403, { detail: 'Only worker accounts can do this.' })
      const rows = responses.filter((r) => r.worker === user.username).map((r) => ({
        ...responseView(r),
        request: workerList(jobs.find((j) => j.id === r.jobId), user),
      }))
      return respond(config, 200, rows)
    }

    // ----- create
    if (path === '/jobs/' && method === 'POST') {
      if (!isCustomer) return respond(config, 403, { detail: 'Only customer accounts can create and manage job requests.' })
      const errors = {}
      const skill = SKILLS.find((x) => x.id === Number(body.skill))
      if (!skill) errors.skill = ['Invalid pk - object does not exist.']
      for (const field of ['title', 'description', 'location']) if (!body[field]) errors[field] = ['This field is required.']
      if (body.request_type === 'direct') {
        const worker = profileById(body.worker)
        if (!worker) errors.worker = ['Choose the worker to send this request to.']
        else if (skill && !hasSkill(worker.owner, skill.id)) errors.worker = ['That worker does not list this skill.']
      } else if (body.worker) errors.worker = ['An open request is not addressed to a worker.']
      if (body.budget_min && body.budget_max && Number(body.budget_min) > Number(body.budget_max)) {
        errors.budget_max = ['The maximum budget cannot be below the minimum.']
      }
      if (Object.keys(errors).length) return respond(config, 400, errors)
      const direct = body.request_type === 'direct'
      const job = addJob(user.username, {
        title: body.title,
        description: body.description,
        location: body.location,
        skillId: skill.id,
        preferred_date: body.preferred_date ?? null,
        budget_min: body.budget_min ?? null,
        budget_max: body.budget_max ?? null,
        request_type: direct ? 'direct' : 'open',
        status: direct ? 'pending' : 'open',
        assignedTo: direct ? profileById(body.worker).owner : null,
      })
      return respond(config, 201, customerDetail(job))
    }

    // ----- one request
    const one = path.match(/^\/jobs\/(\d+)\/$/)
    const sub = path.match(/^\/jobs\/(\d+)\/(cancel|responses|respond|images)\/$/)
    const decide = path.match(/^\/jobs\/(\d+)\/responses\/(\d+)\/(accept|decline)\/$/)
    const myResponse = path.match(/^\/jobs\/responses\/(\d+)\/(withdraw)?\/?$/)
    const jobId = Number((one ?? sub ?? decide)?.[1])
    const job = jobs.find((j) => j.id === jobId)

    if (one && method === 'GET') {
      if (isCustomer) return job?.customer === user.username ? respond(config, 200, customerDetail(job)) : notFound(config)
      if (isWorker) return job && visibleToWorker(job, user) ? respond(config, 200, workerDetail(job, user)) : notFound(config)
      return notFound(config)
    }
    if (one && method === 'PATCH') {
      if (!isCustomer) return respond(config, 403, { detail: 'Only the customer who created a request can change it.' })
      if (!job || job.customer !== user.username) return notFound(config)
      if (!LIVE.includes(job.status)) return conflict(config, `A ${STATUS[job.status].toLowerCase()} request can no longer be edited.`)
      const errors = {}
      for (const field of ['skill', 'request_type', 'status', 'worker']) {
        if (field in body) errors[field] = ['This cannot be changed after the request is created.']
      }
      if (Object.keys(errors).length) return respond(config, 400, errors)
      Object.assign(job, body)
      return respond(config, 200, customerDetail(job))
    }

    if (sub && sub[2] === 'cancel' && method === 'POST') {
      if (!isCustomer) return respond(config, 403, { detail: 'Only customer accounts can create and manage job requests.' })
      if (!job || job.customer !== user.username) return notFound(config)
      if (!LIVE.includes(job.status)) return conflict(config, `A ${STATUS[job.status].toLowerCase()} request cannot be cancelled.`)
      job.status = 'cancelled'
      responses.filter((r) => r.jobId === job.id && r.status === 'pending').forEach((r) => (r.status = 'declined'))
      return respond(config, 200, customerDetail(job))
    }
    if (sub && sub[2] === 'responses' && method === 'GET') {
      if (!isCustomer || !job || job.customer !== user.username) return notFound(config)
      return respond(config, 200, responses.filter((r) => r.jobId === job.id).map(responseView))
    }
    if (decide && method === 'POST') {
      if (!isCustomer) return respond(config, 403, { detail: 'Only customer accounts can create and manage job requests.' })
      if (!job || job.customer !== user.username) return notFound(config)
      const response = responses.find((r) => r.id === Number(decide[2]) && r.jobId === job.id)
      if (!response) return notFound(config, 'Response not found.')
      if (!LIVE.includes(job.status)) return conflict(config, `A ${STATUS[job.status].toLowerCase()} request cannot ${decide[3]} a response.`)
      if (response.status !== 'pending') return conflict(config, `A ${RSTATUS[response.status].toLowerCase()} response cannot be ${decide[3] === 'accept' ? 'accepted' : 'declined'}.`)
      if (decide[3] === 'accept') {
        response.status = 'accepted'
        responses.filter((r) => r.jobId === job.id && r !== response && r.status === 'pending').forEach((r) => (r.status = 'declined'))
        job.status = 'accepted'
        job.assignedTo = response.worker
      } else {
        response.status = 'declined'
        if (job.request_type === 'direct') job.status = 'declined'
      }
      return respond(config, 200, { request: customerDetail(job), response: responseView(response) })
    }
    if (sub && sub[2] === 'images' && method === 'POST') {
      if (!isCustomer || !job || job.customer !== user.username) return notFound(config)
      const file = body.image
      if (!(file instanceof File) || !file.type.startsWith('image/') || file.name.includes('corrupt')) {
        return respond(config, 400, { image: ['That file is not a readable image.'] })
      }
      if (job.images.length >= 5) return respond(config, 400, { image: ['A request can have at most 5 photographs.'] })
      imageCounter += 1
      const image = { id: imageCounter, caption: body.caption ?? '' }
      job.images.push(image)
      return respond(config, 201, imageViews({ images: [image] })[0])
    }

    // ----- completion and reviews (Phase 11)
    const phase = path.match(/^\/jobs\/(\d+)\/(completion|completion\/confirm|completion\/reject|review)\/$/)
    if (phase) {
      const target = jobs.find((j) => j.id === Number(phase[1]))
      const action = phase[2]
      if (action === 'completion') {
        if (!isWorker) return respond(config, 403, { detail: 'Only worker accounts can do this.' })
        if (!target || !visibleToWorker(target, user)) return notFound(config)
        if (target.assignedTo !== user.username) return respond(config, 403, { detail: 'Only the worker assigned to this request can submit it as complete.' })
        if (!body.description?.trim()) return respond(config, 400, { description: ['This field may not be blank.'] })
        if (target.status !== 'accepted') return conflict(config, 'Only an accepted request can be submitted as complete.')
        const completion = { id: target.completions.length + 1, description: body.description, status: 'submitted', submitted_at: '2026-12-09T10:00:00Z' }
        target.completions.push(completion)
        target.status = 'awaiting_confirmation'
        return respond(config, 201, completionViews(target)[0])
      }
      if (!isCustomer) return respond(config, 403, { detail: 'Only customer accounts can create and manage job requests.' })
      if (!target || target.customer !== user.username) return notFound(config)
      const open = target.completions.find((c) => c.status === 'submitted')
      if (action === 'completion/confirm') {
        if (!open) return conflict(config, 'There is no submitted work waiting for your answer.')
        open.status = 'confirmed'
        open.responded_at = '2026-12-10T10:00:00Z'
        target.status = 'completed'
        target.completed_at = '2026-12-10T10:00:00Z'
        return respond(config, 200, customerDetail(target))
      }
      if (action === 'completion/reject') {
        if (!body.reason?.trim()) return respond(config, 400, { reason: ['This field may not be blank.'] })
        if (!open) return conflict(config, 'There is no submitted work waiting for your answer.')
        open.status = 'rejected'
        open.rejection_reason = body.reason
        open.responded_at = '2026-12-10T10:00:00Z'
        target.status = 'accepted'
        return respond(config, 200, customerDetail(target))
      }
      // review
      const errors = {}
      if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) errors.rating = ['A valid integer is required.']
      if (!body.comment?.trim()) errors.comment = ['This field may not be blank.']
      if (Object.keys(errors).length) return respond(config, 400, errors)
      if (method === 'POST') {
        if (target.status !== 'completed') return conflict(config, 'You can review a job only after you have confirmed it was completed.')
        if (target.review) return conflict(config, 'You have already reviewed this job.')
        target.review = { id: 1, rating: body.rating, comment: body.comment }
        return respond(config, 201, reviewView(target))
      }
      if (method === 'PATCH') {
        if (!target.review) return conflict(config, 'There is no review of yours to change.')
        Object.assign(target.review, { rating: body.rating, comment: body.comment })
        return respond(config, 200, reviewView(target))
      }
    }

    // ----- worker responses
    if (sub && sub[2] === 'respond' && method === 'POST') {
      if (!isWorker) return respond(config, 403, { detail: 'Only worker accounts can do this.' })
      if (!job || !visibleToWorker(job, user)) return notFound(config)
      if (!body.message?.trim()) return respond(config, 400, { message: ['This field may not be blank.'] })
      if (!LIVE.includes(job.status)) return conflict(config, 'This request is no longer accepting responses.')
      if (mine(job, user).length) return conflict(config, 'You have already responded to this request.')
      const response = addResponse(job, user.username, {
        message: body.message,
        proposed_price: body.proposed_price ?? null,
        estimated_completion_days: body.estimated_completion_days ?? null,
      })
      return respond(config, 201, responseView(response))
    }
    if (myResponse) {
      if (!isWorker) return respond(config, 403, { detail: 'Only worker accounts can do this.' })
      const response = responses.find((r) => r.id === Number(myResponse[1]) && r.worker === user.username)
      if (!response) return notFound(config, 'Response not found.')
      if (myResponse[2] === 'withdraw' && method === 'POST') {
        if (response.status !== 'pending') return conflict(config, `A ${RSTATUS[response.status].toLowerCase()} response cannot be withdrawn.`)
        response.status = 'withdrawn'
        return respond(config, 200, responseView(response))
      }
      if (method === 'PATCH') {
        if (response.status !== 'pending') return conflict(config, 'Only a pending response on a live request can be changed.')
        Object.assign(response, body)
        return respond(config, 200, responseView(response))
      }
    }
    return respond(config, 405, { detail: `Method "${method}" not allowed.` })
  }

  backend.addHandler(handler)
  return { jobs, responses, addJob, addResponse }
}
