import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import {
  createMyProject,
  deleteProjectImage,
  updateMyProject,
  updateProjectImage,
  uploadProjectImage,
} from '../api/portfolio.js'
import { ErrorAlert } from '../components/ui/Feedback.jsx'
import { DetailsStep, PhotosStep, ProjectStep, ReviewStep, StepIndicator } from './wizardSteps.jsx'
import {
  LIMITS,
  STEPS,
  firstProblem,
  initialValues,
  projectPayload,
  todayISO,
  validatePhotoFile,
  validateStep,
} from './projectForm.js'

let counter = 0
const nextKey = () => `new-${++counter}`

/**
 * Create or edit a project in four steps: Project, Details, Photographs, Review.
 * Saving creates (or updates) the project first, then sends each new photograph as
 * its own multipart request, so progress and errors are reported per photograph.
 */
export default function ProjectWizard({ project, mySkills }) {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [values, setValues] = useState(() => initialValues(project))
  const [items, setItems] = useState(() =>
    (project?.images ?? []).map((image) => ({
      key: `existing-${image.id}`,
      kind: 'existing',
      id: image.id,
      url: image.url,
      caption: image.caption,
      savedCaption: image.caption,
      status: 'idle',
    })),
  )
  const [errors, setErrors] = useState({})
  const [photoProblems, setPhotoProblems] = useState([])
  const [phase, setPhase] = useState({ state: 'idle' })
  // Once the project exists on the server, further saves update it instead of creating another.
  const [saved, setSaved] = useState(project ?? null)
  const headingRef = useRef(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [step])

  // Release temporary preview addresses when the form goes away.
  const previews = useRef([])
  useEffect(() => {
    const urls = previews.current
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  const set = (name) => (event) => setValues((v) => ({ ...v, [name]: event.target.value }))
  const toggleSkill = (id) =>
    setValues((v) => ({
      ...v,
      skill_ids: v.skill_ids.includes(id) ? v.skill_ids.filter((x) => x !== id) : [...v.skill_ids, id],
    }))
  const patchItem = (key, changes) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...changes } : i)))

  function addPhotos(files) {
    const problems = []
    const accepted = []
    let room = LIMITS.images - items.filter((i) => !i.removed).length
    for (const file of files) {
      const problem = validatePhotoFile(file)
      if (problem) problems.push(`${file.name}: ${problem}`)
      else if (room <= 0) problems.push(`${file.name}: A project can have at most ${LIMITS.images} photographs.`)
      else {
        const preview = URL.createObjectURL(file)
        previews.current.push(preview)
        accepted.push({ key: nextKey(), kind: 'new', file, preview, caption: '', status: 'idle' })
        room -= 1
      }
    }
    setPhotoProblems(problems)
    if (accepted.length) setItems((list) => [...list, ...accepted])
  }

  const removePhoto = (key) =>
    setItems((list) =>
      list.flatMap((item) => {
        if (item.key !== key) return [item]
        return item.kind === 'new' ? [] : [{ ...item, removed: true }]
      }),
    )

  function next() {
    const found = step <= 1 ? validateStep(step, values) : {}
    setErrors(found)
    if (Object.keys(found).length === 0) setStep((s) => s + 1)
  }

  async function save() {
    if (phase.state === 'saving') return
    const problem = firstProblem(values)
    if (problem) {
      setErrors(problem.errors)
      setStep(problem.step)
      return
    }

    setPhase({ state: 'saving', message: 'Saving project…' })
    let current = saved
    try {
      if (!current) {
        current = await createMyProject(projectPayload(values, null))
      } else {
        const changes = projectPayload(values, current)
        if (Object.keys(changes).length) current = await updateMyProject(current.id, changes)
      }
      setSaved(current)
    } catch (error) {
      const parsed = parseApiError(error, { fallback: "We couldn't save the project. Please try again." })
      setErrors(parsed.fieldErrors)
      setPhase({ state: 'error', message: parsed.message })
      const first = firstProblem(values)
      if (first || Object.keys(parsed.fieldErrors).length) setStep(0)
      return
    }

    let failures = 0
    const projectId = current.id

    for (const item of items.filter((i) => i.removed)) {
      try {
        await deleteProjectImage(projectId, item.id)
        setItems((list) => list.filter((i) => i.key !== item.key))
      } catch {
        failures += 1
        patchItem(item.key, { error: "This photograph couldn't be removed." })
      }
    }
    for (const item of items.filter((i) => i.kind === 'existing' && !i.removed && i.caption !== i.savedCaption)) {
      try {
        await updateProjectImage(projectId, item.id, { caption: item.caption })
        patchItem(item.key, { savedCaption: item.caption })
      } catch {
        failures += 1
        patchItem(item.key, { error: "This caption couldn't be saved." })
      }
    }

    const pending = items.filter((i) => i.kind === 'new' && i.status !== 'done')
    for (const [index, item] of pending.entries()) {
      setPhase({ state: 'saving', message: `Uploading photograph ${index + 1} of ${pending.length}…` })
      patchItem(item.key, { status: 'uploading', progress: 0, error: undefined })
      try {
        await uploadProjectImage(projectId, item.file, item.caption, (event) => {
          if (event.total) patchItem(item.key, { progress: Math.round((event.loaded / event.total) * 100) })
        })
        patchItem(item.key, { status: 'done', progress: 100 })
      } catch (error) {
        failures += 1
        const parsed = parseApiError(error, { fallback: "This photograph couldn't be uploaded." })
        patchItem(item.key, { status: 'error', error: parsed.fieldErrors.image ?? parsed.message })
      }
    }

    if (failures === 0) {
      navigate('/profile/portfolio', { state: { notice: `“${current.title}” was saved.` } })
      return
    }
    setStep(2)
    setPhase({
      state: 'error',
      message: `Your project is saved, but ${failures} ${failures === 1 ? 'photograph needs' : 'photographs need'} attention. Fix or remove ${failures === 1 ? 'it' : 'them'} below, then save again.`,
    })
  }

  const visibleItems = items.filter((i) => !i.removed)
  const preview = {
    ...values,
    title: values.title.trim() || 'Untitled project',
    completion_date: values.completion_date || todayISO(),
    skills: mySkills.filter((entry) => values.skill_ids.includes(entry.skill.id)).map((entry) => ({ ...entry.skill, category: entry.category })),
    images: visibleItems.map((item) => ({
      key: item.key,
      caption: item.caption,
      preview: item.kind === 'new' ? item.preview : undefined,
      url: item.url,
      protected: item.kind === 'existing',
    })),
  }

  const isEditing = Boolean(project)
  const saving = phase.state === 'saving'

  return (
    <div className="container sp-editor sp-wizard">
      <p className="sp-eyebrow">My portfolio</p>
      <h1 className="sp-auth-title">{isEditing ? 'Edit project' : 'Add a project'}</h1>
      <StepIndicator step={step} />

      <h2 className="sp-form-heading sp-step-heading" tabIndex="-1" ref={headingRef}>
        Step {step + 1} of {STEPS.length}: {STEPS[step]}
      </h2>

      {Object.keys(errors).length > 0 && step <= 1 && <ErrorAlert message="Please fix the highlighted fields." />}

      <form onSubmit={(e) => e.preventDefault()} noValidate>
        {step === 0 && <ProjectStep values={values} errors={errors} set={set} />}
        {step === 1 && (
          <DetailsStep values={values} errors={errors} set={set} mySkills={mySkills} toggleSkill={toggleSkill} />
        )}
        {step === 2 && (
          <PhotosStep items={items} onAdd={addPhotos} onCaption={(key, caption) => patchItem(key, { caption })} onRemove={removePhoto} problems={photoProblems} />
        )}
        {step === 3 && <ReviewStep values={values} set={set} preview={preview} phase={phase} isEditing={isEditing} />}
        {step === 2 && phase.state === 'error' && <ErrorAlert message={phase.message} />}

        <div className="sp-wizard-actions">
          {step > 0 ? (
            <button type="button" className="btn btn-outline-secondary" onClick={() => setStep((s) => s - 1)} disabled={saving}>
              Back
            </button>
          ) : (
            <Link to="/profile/portfolio" className="btn btn-outline-secondary">Cancel</Link>
          )}
          {step < STEPS.length - 1 ? (
            <button type="button" className="btn btn-primary" onClick={next}>
              {step === 2 ? 'Review' : 'Next'}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : isEditing || saved ? 'Save changes' : 'Save project'}
            </button>
          )}
          {step === 2 && saved && (
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Retry saving'}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
