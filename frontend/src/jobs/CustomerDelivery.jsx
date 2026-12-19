import { useState } from 'react'

import { parseApiError } from '../api/errors.js'
import { confirmCompletion, createReview, rejectCompletion, updateReview } from '../api/jobs.js'
import { ErrorAlert } from '../components/ui/Feedback.jsx'
import { TextAreaField } from '../components/ui/FormFields.jsx'
import ReviewForm from '../reviews/ReviewForm.jsx'
import { ReviewItem } from '../reviews/ReviewList.jsx'
import CompletionHistory from './CompletionHistory.jsx'
import { LIMITS, formatStamp, validateRejection } from './jobUtils.js'

/** Awaiting confirmation: the customer decides. Nothing is completed until they confirm. */
function Decision({ job, onJobChanged, onNotice }) {
  const [mode, setMode] = useState(null) // null | 'confirm' | 'reject'
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function run(action, notice) {
    setBusy(true)
    setError(null)
    try {
      onJobChanged(await action())
      onNotice(notice)
    } catch (err) {
      setError(parseApiError(err, { fallback: 'We could not save your answer.' }).message)
      setBusy(false)
    }
  }

  function reject(e) {
    e.preventDefault()
    const problem = validateRejection(reason)
    setReasonError(problem)
    if (!problem) run(() => rejectCompletion(job.id, reason.trim()), 'The worker was told what is still missing. They can submit again.')
  }

  return (
    <div className="sp-job-panel" role="group" aria-label="Confirm the work">
      <p className="mb-2"><strong>{job.assigned_worker?.professional_name ?? 'The worker'} says this job is finished.</strong> Read their description and photographs below, then confirm or report what is missing.</p>
      <ErrorAlert message={error} className="mb-2" />
      {mode === null && (
        <div className="sp-work-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setMode('confirm')}>Confirm the work is done</button>
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setMode('reject')}>Report incomplete work</button>
        </div>
      )}
      {mode === 'confirm' && (
        <div className="sp-skill-confirm" role="group" aria-label="Confirm completion?">
          <p className="mb-2">Confirm that the work was done? The job will be marked completed. This cannot be undone.</p>
          <button type="button" className="btn btn-primary btn-sm me-2" disabled={busy} onClick={() => run(() => confirmCompletion(job.id), 'The job is completed. You can now review the worker.')}>{busy ? 'Confirming…' : 'Yes, it is done'}</button>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => setMode(null)}>Not yet</button>
        </div>
      )}
      {mode === 'reject' && (
        <form onSubmit={reject} noValidate className="sp-skill-confirm">
          <TextAreaField
            id="reject-reason"
            label="What is not finished?"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            count={reason.length}
            limit={LIMITS.reason}
            error={reasonError}
            hint="The worker will see this and can fix the work and submit again."
          />
          <button type="submit" className="btn btn-primary btn-sm me-2" disabled={busy}>{busy ? 'Sending…' : 'Send to the worker'}</button>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => setMode(null)}>Cancel</button>
        </form>
      )}
    </div>
  )
}

function ReviewPanel({ job, onJobChanged, onNotice }) {
  const [editing, setEditing] = useState(false)

  if (job.review && !editing) {
    return (
      <section aria-labelledby="review-title" className="mt-4">
        <h3 id="review-title" className="sp-section-title">Your review</h3>
        <ul className="sp-review-list list-unstyled"><ReviewItem review={job.review} /></ul>
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setEditing(true)}>Edit your review</button>
      </section>
    )
  }
  if (job.review || job.can_review) {
    const existing = job.review
    return (
      <section aria-labelledby="review-title" className="mt-4">
        <h3 id="review-title" className="sp-section-title">{existing ? 'Edit your review' : 'Review this worker'}</h3>
        <ReviewForm
          initial={existing}
          submitLabel={existing ? 'Save review' : 'Submit review'}
          onCancel={existing ? () => setEditing(false) : undefined}
          onSave={async (payload) => {
            const saved = existing ? await updateReview(job.id, payload) : await createReview(job.id, payload)
            onJobChanged({ ...job, review: saved, can_review: false })
            setEditing(false)
            onNotice(existing ? 'Your review was updated.' : 'Thank you. Your review was published on the worker’s profile.')
          }}
        />
      </section>
    )
  }
  return null
}

/** Everything about the worker's delivery, from the customer's side. */
export default function CustomerDelivery({ job: raw, onJobChanged, onNotice }) {
  const job = { ...raw, completions: raw.completions ?? [] }
  const relevant = ['awaiting_confirmation', 'completed'].includes(job.status) || job.completions.length > 0
  if (!relevant) return null
  return (
    <section aria-labelledby="delivery-title" className="mt-5">
      <h2 id="delivery-title" className="sp-section-title">Delivery</h2>
      {job.status === 'awaiting_confirmation' && <Decision job={job} onJobChanged={onJobChanged} onNotice={onNotice} />}
      {job.status === 'accepted' && job.completions.length > 0 && (
        <p className="sp-job-meta">You reported the work as incomplete. The worker can submit it again.</p>
      )}
      {job.status === 'completed' && (
        <p><strong>You confirmed this job{job.completed_at ? ` on ${formatStamp(job.completed_at)}` : ''}.</strong></p>
      )}
      <CompletionHistory completions={job.completions} />
      {job.status === 'completed' && <ReviewPanel job={job} onJobChanged={onJobChanged} onNotice={onNotice} />}
    </section>
  )
}
