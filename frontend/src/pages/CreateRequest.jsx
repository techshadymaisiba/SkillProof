import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { createJob, uploadJobImage } from '../api/jobs.js'
import { getSkills, getCategories } from '../api/skills.js'
import { useResource } from '../api/useResource.js'
import { getPublicProfile } from '../api/workers.js'
import { EmptyState, ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import RequestDetailsFields from '../jobs/RequestDetailsFields.jsx'
import { LIMITS, photoProblem, requestPayload, validateRequest } from '../jobs/jobUtils.js'

const EMPTY = { title: '', description: '', skill: '', location: '', preferred_date: '', budget_min: '', budget_max: '' }

function SkillPicker({ value, error, onChange }) {
  const [category, setCategory] = useState('')
  const categories = useResource('job-categories', getCategories)
  const skills = useResource(`job-skills-${category}`, () => (category ? getSkills(category) : Promise.resolve([])))

  return (
    <div className="row">
      <div className="col-sm-6 mb-3">
        <label htmlFor="req-category" className="form-label">Type of work</label>
        <select
          id="req-category"
          className="form-select"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value)
            onChange('')
          }}
          disabled={categories.status !== 'ready'}
        >
          <option value="">{categories.status === 'loading' ? 'Loading…' : 'Choose a category'}</option>
          {(categories.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      <div className="col-sm-6 mb-3">
        <label htmlFor="req-skill" className="form-label">Skill needed</label>
        <select
          id="req-skill"
          className={`form-select${error ? ' is-invalid' : ''}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={!category || skills.status !== 'ready'}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? 'req-skill-error' : undefined}
        >
          <option value="">{category ? 'Choose a skill' : 'Choose a category first'}</option>
          {(skills.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        {error && <div id="req-skill-error" className="sp-field-error"><i className="bi bi-exclamation-circle" aria-hidden="true"></i> {error}</div>}
      </div>
    </div>
  )
}

function WorkerSkillPicker({ profile, value, error, onChange }) {
  const options = (profile.skills ?? []).flatMap((g) => g.skills.map((s) => ({ ...s, category: g.category.name })))
  return (
    <div className="mb-3">
      <label htmlFor="req-skill" className="form-label">Skill needed</label>
      <select
        id="req-skill"
        className={`form-select${error ? ' is-invalid' : ''}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby="req-skill-hint"
      >
        <option value="">Choose a skill</option>
        {options.map((s) => (
          <option key={s.id} value={s.id}>{s.name} ({s.category})</option>
        ))}
      </select>
      <div id="req-skill-hint" className="form-text">{profile.professional_name} can only be asked for skills on their profile.</div>
      {error && <div className="sp-field-error"><i className="bi bi-exclamation-circle" aria-hidden="true"></i> {error}</div>}
    </div>
  )
}

export default function CreateRequest() {
  const [params] = useSearchParams()
  const workerId = params.get('worker')
  const navigate = useNavigate()
  const profile = useResource(`job-worker-${workerId ?? 'none'}`, () => (workerId ? getPublicProfile(workerId) : Promise.resolve(null)))

  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [files, setFiles] = useState([])
  const [photoErrors, setPhotoErrors] = useState([])
  const [busy, setBusy] = useState(false)
  const fileInput = useRef(null)

  if (workerId && profile.status === 'loading') return <Loading fullPage label="Loading worker…" />
  if (workerId && profile.status === 'error') {
    return (
      <div className="container sp-narrow py-5">
        <EmptyState icon="bi-person-x" title="That worker isn't available" actionTo="/requests/new" actionLabel="Publish an open request instead">
          They may have been removed, or the link may be wrong.
        </EmptyState>
      </div>
    )
  }

  const worker = profile.data
  const isDirect = Boolean(worker)
  const onChange = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }))

  function addFiles(e) {
    const chosen = Array.from(e.target.files ?? [])
    e.target.value = ''
    const problems = []
    const accepted = []
    for (const file of chosen) {
      const problem = photoProblem(file)
      if (problem) problems.push(problem)
      else if (files.length + accepted.length >= LIMITS.images) {
        problems.push(`You can attach up to ${LIMITS.images} photographs.`)
        break
      } else accepted.push(file)
    }
    setPhotoErrors(problems)
    setFiles((current) => [...current, ...accepted])
  }

  async function submit(e) {
    e.preventDefault()
    const found = validateRequest(values)
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length) return

    setBusy(true)
    let job
    try {
      const payload = { ...requestPayload(values), skill: Number(values.skill), request_type: isDirect ? 'direct' : 'open' }
      if (isDirect) payload.worker = worker.id
      job = await createJob(payload)
    } catch (err) {
      const parsed = parseApiError(err, { fallback: "We couldn't send your request." })
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
      setBusy(false)
      return
    }

    // The request exists now. Photographs go up one by one; a failure must not lose the request.
    let failed = 0
    for (const file of files) {
      try {
        await uploadJobImage(job.id, file)
      } catch {
        failed += 1
      }
    }
    const notice = isDirect ? `Your request was sent to ${worker.professional_name}.` : 'Your request is published. Workers with this skill can now respond.'
    navigate(`/requests/${job.id}`, {
      replace: true,
      state: {
        notice,
        warning: failed ? `${failed} ${failed === 1 ? 'photograph' : 'photographs'} could not be uploaded. Your request was still created.` : null,
      },
    })
  }

  return (
    <div className="container sp-editor sp-narrow-form">
      <p className="sp-eyebrow">{isDirect ? 'Request a worker' : 'Open request'}</p>
      <h1 className="sp-auth-title">{isDirect ? `Ask ${worker.professional_name} for help` : 'Describe the work you need'}</h1>
      <p className="sp-intro">
        {isDirect ? (
          <>Only {worker.professional_name} will see this request. Prefer to hear from several workers? <Link to="/requests/new">Publish an open request instead</Link>.</>
        ) : (
          <>Workers who list the skill you choose can see this request and respond with a message and, if they like, a price. To ask one worker, open their profile and choose “Request this worker”.</>
        )}
      </p>

      <form onSubmit={submit} noValidate>
        <ErrorAlert message={formError} className="mb-3" />
        {isDirect ? (
          <WorkerSkillPicker profile={worker} value={values.skill} error={errors.skill ?? errors.worker} onChange={(v) => setValues((s) => ({ ...s, skill: v }))} />
        ) : (
          <SkillPicker value={values.skill} error={errors.skill} onChange={(v) => setValues((s) => ({ ...s, skill: v }))} />
        )}
        <RequestDetailsFields values={values} errors={errors} onChange={onChange} />

        <div className="mb-4">
          <label htmlFor="req-photos" className="form-label">Reference photographs (optional)</label>
          <input id="req-photos" ref={fileInput} type="file" className="form-control" accept="image/jpeg,image/png,image/webp" multiple onChange={addFiles} disabled={files.length >= LIMITS.images} aria-describedby="req-photos-hint" />
          <div id="req-photos-hint" className="form-text">
            Up to {LIMITS.images} JPG, PNG or WebP photographs, {LIMITS.photo_mb} MB each. Only you and workers who can see this request can view them. Location data is removed from photographs.
          </div>
          {photoErrors.map((p) => (
            <div key={p} className="sp-field-error"><i className="bi bi-exclamation-circle" aria-hidden="true"></i> {p}</div>
          ))}
          {files.length > 0 && (
            <ul className="sp-job-files list-unstyled">
              {files.map((file, i) => (
                <li key={`${file.name}-${i}`}>
                  <span><i className="bi bi-image" aria-hidden="true"></i> {file.name}</span>
                  <button type="button" className="btn btn-link btn-sm" onClick={() => setFiles((f) => f.filter((_, j) => j !== i))} aria-label={`Remove ${file.name}`}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button type="submit" className="btn btn-primary me-2" disabled={busy}>
          {busy ? 'Sending…' : isDirect ? 'Send request' : 'Publish request'}
        </button>
        <Link to="/requests" className="btn btn-outline-secondary">Cancel</Link>
      </form>
    </div>
  )
}
