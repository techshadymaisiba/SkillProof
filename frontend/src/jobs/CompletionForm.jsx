import { useRef, useState } from 'react'

import { parseApiError } from '../api/errors.js'
import { submitCompletion } from '../api/jobs.js'
import { ErrorAlert } from '../components/ui/Feedback.jsx'
import { TextAreaField } from '../components/ui/FormFields.jsx'
import { LIMITS, photoProblem, validateCompletion } from './jobUtils.js'

/** The assigned worker says the work is finished. Photographs are optional evidence. */
export default function CompletionForm({ jobId, onSubmitted }) {
  const [description, setDescription] = useState('')
  const [files, setFiles] = useState([])
  const [photoErrors, setPhotoErrors] = useState([])
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef(null)

  function addFiles(e) {
    const problems = []
    const accepted = []
    for (const file of Array.from(e.target.files ?? [])) {
      const problem = photoProblem(file)
      if (problem) problems.push(problem)
      else if (files.length + accepted.length >= LIMITS.images) problems.push(`You can attach up to ${LIMITS.images} photographs.`)
      else accepted.push(file)
    }
    setPhotoErrors(problems)
    setFiles((current) => [...current, ...accepted])
    if (fileInput.current) fileInput.current.value = ''
  }

  async function submit(e) {
    e.preventDefault()
    const found = validateCompletion({ description })
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      onSubmitted(await submitCompletion(jobId, { description: description.trim(), files }))
    } catch (err) {
      const parsed = parseApiError(err, { fallback: "We couldn't submit your work." })
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="sp-job-panel">
      <ErrorAlert message={formError} className="mb-3" />
      <TextAreaField
        id="done-description"
        label="What did you do?"
        rows={5}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        count={description.length}
        limit={LIMITS.completion}
        error={errors.description}
        hint="Describe the finished work. The customer will confirm it, or tell you what is still missing."
      />
      <div className="mb-3">
        <label htmlFor="done-photos" className="form-label">Photographs of the finished work (optional)</label>
        <input id="done-photos" ref={fileInput} type="file" className="form-control" accept="image/jpeg,image/png,image/webp" multiple onChange={addFiles} disabled={files.length >= LIMITS.images} aria-describedby="done-photos-hint" />
        <div id="done-photos-hint" className="form-text">
          Up to {LIMITS.images} JPG, PNG or WebP photographs, {LIMITS.photo_mb} MB each. Only the customer can see them. Location data is removed.
        </div>
        {photoErrors.map((p) => <div key={p} className="sp-field-error"><i className="bi bi-exclamation-circle" aria-hidden="true"></i> {p}</div>)}
        {errors.images && <div className="sp-field-error"><i className="bi bi-exclamation-circle" aria-hidden="true"></i> {errors.images}</div>}
        {files.length > 0 && (
          <ul className="sp-job-files list-unstyled">
            {files.map((file, i) => (
              <li key={`${file.name}-${i}`}>
                <span>{file.name}</span>
                <button type="button" className="btn btn-link btn-sm" onClick={() => setFiles((c) => c.filter((_, n) => n !== i))} aria-label={`Remove ${file.name}`}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit as finished'}</button>
    </form>
  )
}
