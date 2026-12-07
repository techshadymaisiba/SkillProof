// Mirrors backend/portfolio (models, constants). The backend stays authoritative;
// these only give people quick feedback.

export const LIMITS = Object.freeze({
  title: 120,
  description: 2000,
  problem_statement: 1500,
  solution_description: 1500,
  location: 100,
  caption: 200,
  images: 8,
  photo_mb: 5,
})

export const PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp'])

export const VISIBILITY_OPTIONS = Object.freeze([
  { value: 'private', label: 'Private', hint: 'Only you can see this project and its photographs.' },
  { value: 'public', label: 'Public', hint: 'Anyone can see it under Selected Work on your profile.' },
])

export const STEPS = Object.freeze(['Project', 'Details', 'Photographs', 'Review'])

export function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function formatDate(iso) {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
}

export function initialValues(project) {
  return {
    title: project?.title ?? '',
    description: project?.description ?? '',
    problem_statement: project?.problem_statement ?? '',
    solution_description: project?.solution_description ?? '',
    completion_date: project?.completion_date ?? '',
    location: project?.location ?? '',
    visibility: project?.visibility ?? 'private',
    skill_ids: (project?.skills ?? []).map((s) => s.id).sort((a, b) => a - b),
  }
}

const REQUIRED_TEXT = {
  title: 'Give the project a title.',
  description: 'Describe the work that was done.',
  problem_statement: 'Describe the problem or task.',
  solution_description: 'Describe what you did to solve it.',
}

/** Errors for the fields on one step (0 = Project, 1 = Details). */
export function validateStep(step, values) {
  const errors = {}
  const tooLong = (max) => `Keep this to ${max} characters or fewer.`
  if (step === 0) {
    for (const field of Object.keys(REQUIRED_TEXT)) {
      const text = values[field].trim()
      if (!text) errors[field] = REQUIRED_TEXT[field]
      else if (text.length > LIMITS[field]) errors[field] = tooLong(LIMITS[field])
    }
  }
  if (step === 1) {
    if (!values.completion_date) errors.completion_date = 'When was the work completed?'
    else if (values.completion_date > todayISO()) errors.completion_date = 'The completion date cannot be in the future.'
    if (values.location.trim().length > LIMITS.location) errors.location = tooLong(LIMITS.location)
  }
  return errors
}

/** Checks every step. Returns { step, errors } for the first one with problems, or null. */
export function firstProblem(values) {
  for (const step of [0, 1]) {
    const errors = validateStep(step, values)
    if (Object.keys(errors).length) return { step, errors }
  }
  return null
}

export function validatePhotoFile(file) {
  if (!PHOTO_TYPES.includes(file.type)) return 'Choose a JPG, PNG or WebP photograph.'
  if (file.size > LIMITS.photo_mb * 1024 * 1024) return `Each photograph must be ${LIMITS.photo_mb} MB or smaller.`
  return null
}

/**
 * JSON body for the project. Creating sends everything; editing sends only what changed.
 * Returns {} when nothing changed.
 */
export function projectPayload(values, project) {
  const saved = initialValues(project)
  const body = {}
  for (const field of ['title', 'description', 'problem_statement', 'solution_description', 'location']) {
    const value = values[field].trim()
    if (!project || value !== saved[field].trim()) body[field] = value
  }
  if (!project || values.completion_date !== saved.completion_date) body.completion_date = values.completion_date
  if (!project || values.visibility !== saved.visibility) body.visibility = values.visibility
  const skills = [...values.skill_ids].sort((a, b) => a - b)
  if (!project || skills.join() !== saved.skill_ids.join()) body.skill_ids = skills
  return body
}

/** [{ category, skills: [skill] }] from a flat list of skills that each carry their category. */
export function groupByCategory(skills) {
  const groups = []
  for (const skill of [...skills].sort((a, b) => a.category.name.localeCompare(b.category.name) || a.name.localeCompare(b.name))) {
    const last = groups[groups.length - 1]
    if (last && last.category.id === skill.category.id) last.skills.push(skill)
    else groups.push({ category: skill.category, skills: [skill] })
  }
  return groups
}
