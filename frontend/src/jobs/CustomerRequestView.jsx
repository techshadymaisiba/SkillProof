import { useState } from 'react'
import { Link } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { acceptResponse, cancelJob, declineResponse, getJobResponses, updateJob } from '../api/jobs.js'
import { useResource } from '../api/useResource.js'
import { ErrorAlert, Loading, SuccessNotice } from '../components/ui/Feedback.jsx'
import CustomerDelivery from './CustomerDelivery.jsx'
import RequestDetailsFields from './RequestDetailsFields.jsx'
import RequestPhotos from './RequestPhotos.jsx'
import StatusBadge from './StatusBadge.jsx'
import { budgetText, daysText, formatAmount, formatDate, formatStamp, requestPayload, validateRequest } from './jobUtils.js'

function EditForm({ job, onSaved, onCancel }) {
  const [values, setValues] = useState({
    title: job.title,
    description: job.description,
    location: job.location,
    preferred_date: job.preferred_date ?? '',
    budget_min: job.budget_min ?? '',
    budget_max: job.budget_max ?? '',
  })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [busy, setBusy] = useState(false)
  const onChange = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    const found = validateRequest(values, { isNew: false })
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length) return
    // On edit, an emptied optional field must be sent as null to clear it.
    const payload = requestPayload(values)
    for (const field of ['preferred_date', 'budget_min', 'budget_max']) {
      if (!(field in payload)) payload[field] = null
    }
    setBusy(true)
    try {
      onSaved(await updateJob(job.id, payload))
    } catch (err) {
      const parsed = parseApiError(err, { fallback: "We couldn't save your changes." })
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="sp-job-panel">
      <h2 className="sp-section-title">Edit request</h2>
      <ErrorAlert message={formError} className="mb-3" />
      <RequestDetailsFields values={values} errors={errors} onChange={onChange} idPrefix="edit" />
      <button type="submit" className="btn btn-primary me-2" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
    </form>
  )
}

function ResponseCard({ response, canDecide, busy, onAccept, onDecline }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <li className="sp-job-response">
      <div className="sp-job-response-head">
        <h3 className="sp-job-response-name">
          <Link to={`/workers/${response.worker.id}`}>{response.worker.professional_name}</Link>
        </h3>
        <StatusBadge status={response.status} label={response.status_label} />
      </div>
      {response.worker.headline && <p className="sp-job-meta">{response.worker.headline}</p>}
      <p className="sp-job-message">{response.message}</p>
      <p className="sp-job-meta">
        Proposed price: {response.proposed_price ? formatAmount(response.proposed_price) : 'Not stated'}
        {' · '}Estimated time: {daysText(response.estimated_completion_days) ?? 'Not stated'}
        {' · '}Sent {formatStamp(response.created_at)}
      </p>
      {canDecide && response.status === 'pending' && (
        confirming ? (
          <div className="sp-skill-confirm" role="group" aria-label={`Accept ${response.worker.professional_name}?`}>
            <p className="mb-2">
              Accept {response.worker.professional_name}? Other pending responses will be declined and nobody else will be able to respond.
            </p>
            <button type="button" className="btn btn-primary btn-sm me-2" onClick={onAccept} disabled={busy}>
              {busy ? 'Accepting…' : 'Yes, accept'}
            </button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setConfirming(false)} disabled={busy}>
              Not yet
            </button>
          </div>
        ) : (
          <div className="sp-work-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setConfirming(true)} disabled={busy} aria-label={`Accept response from ${response.worker.professional_name}`}>
              Accept
            </button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onDecline} disabled={busy} aria-label={`Decline response from ${response.worker.professional_name}`}>
              Decline
            </button>
          </div>
        )
      )}
    </li>
  )
}

function Responses({ job, onJobChanged, onNotice }) {
  const { status, data, error, reload } = useResource(`responses-${job.id}-${job.status}`, () => getJobResponses(job.id))
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState(null)
  const canDecide = job.status === 'open' || job.status === 'pending'

  async function decide(response, action, label) {
    setBusyId(response.id)
    setActionError(null)
    try {
      const result = await action(job.id, response.id)
      onJobChanged(result.request)
      onNotice(`${label} ${response.worker.professional_name}'s response.`)
      reload()
    } catch (err) {
      setActionError(parseApiError(err, { fallback: "We couldn't update that response." }).message)
      reload()
    }
    setBusyId(null)
  }

  return (
    <section aria-labelledby="responses-title" className="mt-5">
      <h2 id="responses-title" className="sp-section-title">Responses</h2>
      {actionError && <ErrorAlert message={actionError} className="mb-3" />}
      {status === 'loading' && <Loading label="Loading responses…" />}
      {status === 'error' && <ErrorAlert message={parseApiError(error, { fallback: "We couldn't load the responses." }).message} onRetry={reload} />}
      {status === 'ready' && data.length === 0 && (
        <p className="sp-empty-text">
          {job.request_type === 'direct' ? `${job.assigned_worker?.professional_name ?? 'The worker'} hasn't responded yet.` : "No worker has responded yet. They'll appear here."}
        </p>
      )}
      {status === 'ready' && data.length > 0 && (
        <ul className="list-unstyled sp-job-responses">
          {data.map((response) => (
            <ResponseCard
              key={response.id}
              response={response}
              canDecide={canDecide}
              busy={busyId === response.id}
              onAccept={() => decide(response, acceptResponse, 'You accepted')}
              onDecline={() => decide(response, declineResponse, 'You declined')}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

export default function CustomerRequestView({ job, onJobChanged, notice: initialNotice, warning }) {
  const [editing, setEditing] = useState(false)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(initialNotice ?? null)

  async function cancel() {
    setBusy(true)
    setError(null)
    try {
      onJobChanged(await cancelJob(job.id))
      setNotice('This request was cancelled.')
    } catch (err) {
      setError(parseApiError(err, { fallback: "We couldn't cancel this request." }).message)
    }
    setConfirmingCancel(false)
    setBusy(false)
  }

  return (
    <div className="container sp-editor">
      <p className="sp-job-back"><Link to="/requests"><i className="bi bi-arrow-left" aria-hidden="true"></i> My requests</Link></p>
      {notice && <SuccessNotice onDismiss={() => setNotice(null)}>{notice}</SuccessNotice>}
      {warning && <div className="alert alert-warning" role="status">{warning}</div>}
      <ErrorAlert message={error} className="mb-3" />

      <header className="sp-job-head">
        <div>
          <p className="sp-eyebrow">{job.type_label} request</p>
          <h1 className="sp-auth-title mb-2">{job.title}</h1>
        </div>
        <StatusBadge status={job.status} label={job.status_label} />
      </header>

      {editing ? (
        <EditForm
          job={job}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => {
            onJobChanged(updated)
            setEditing(false)
            setNotice('Your changes were saved.')
          }}
        />
      ) : (
        <>
          <dl className="sp-dl sp-job-facts">
            <div className="sp-dl-row"><dt>Skill</dt><dd>{job.skill.name} · {job.skill.category}</dd></div>
            <div className="sp-dl-row"><dt>Location</dt><dd>{job.location}</dd></div>
            <div className="sp-dl-row"><dt>Preferred date</dt><dd>{job.preferred_date ? formatDate(job.preferred_date) : 'Flexible'}</dd></div>
            <div className="sp-dl-row"><dt>Budget</dt><dd>{budgetText(job.budget_min, job.budget_max)}</dd></div>
            {job.request_type === 'direct' && job.assigned_worker && (
              <div className="sp-dl-row"><dt>Sent to</dt><dd><Link to={`/workers/${job.assigned_worker.id}`}>{job.assigned_worker.professional_name}</Link></dd></div>
            )}
            {job.request_type === 'open' && !['open', 'pending', 'cancelled', 'declined'].includes(job.status) && job.assigned_worker && (
              <div className="sp-dl-row"><dt>Worker</dt><dd><Link to={`/workers/${job.assigned_worker.id}`}>{job.assigned_worker.professional_name}</Link></dd></div>
            )}
            <div className="sp-dl-row"><dt>Created</dt><dd>{formatStamp(job.created_at)}</dd></div>
          </dl>
          <p className="sp-job-description">{job.description}</p>
          <RequestPhotos images={job.images} />

          {(job.can_edit || job.can_cancel) && (
            confirmingCancel ? (
              <div className="sp-skill-confirm" role="group" aria-label="Cancel this request?">
                <p className="mb-2">Cancel this request? Workers will no longer be able to respond, and pending responses are declined.</p>
                <button type="button" className="btn btn-primary btn-sm me-2" onClick={cancel} disabled={busy}>{busy ? 'Cancelling…' : 'Yes, cancel it'}</button>
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setConfirmingCancel(false)} disabled={busy}>Keep it</button>
              </div>
            ) : (
              <div className="sp-work-actions">
                {job.can_edit && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setEditing(true)}>Edit request</button>}
                {job.can_cancel && <button type="button" className="btn btn-link btn-sm" onClick={() => setConfirmingCancel(true)}>Cancel request</button>}
              </div>
            )
          )}
        </>
      )}

      <CustomerDelivery job={job} onJobChanged={onJobChanged} onNotice={setNotice} />
      <Responses job={job} onJobChanged={onJobChanged} onNotice={setNotice} />
    </div>
  )
}
