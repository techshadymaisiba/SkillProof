import { useState } from 'react'
import { Link } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { respondToJob, updateMyResponse, withdrawMyResponse } from '../api/jobs.js'
import { ErrorAlert, SuccessNotice } from '../components/ui/Feedback.jsx'
import CompletionForm from './CompletionForm.jsx'
import CompletionHistory from './CompletionHistory.jsx'
import RequestPhotos from './RequestPhotos.jsx'
import ResponseForm from './ResponseForm.jsx'
import StatusBadge from './StatusBadge.jsx'
import { budgetText, daysText, formatAmount, formatDate, formatStamp } from './jobUtils.js'
import { ReviewItem } from '../reviews/ReviewList.jsx'

function MyResponse({ response, canChange, onChanged, onNotice }) {
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const pending = response.status === 'pending'

  async function withdraw() {
    setBusy(true)
    setError(null)
    try {
      onChanged(await withdrawMyResponse(response.id))
      onNotice('You withdrew your response.')
    } catch (err) {
      setError(parseApiError(err, { fallback: "We couldn't withdraw your response." }).message)
    }
    setConfirming(false)
    setBusy(false)
  }

  if (editing) {
    return (
      <div className="sp-job-panel">
        <h3 className="sp-section-title">Edit your response</h3>
        <ResponseForm
          initial={response}
          submitLabel="Save changes"
          idPrefix="edit-resp"
          onCancel={() => setEditing(false)}
          onSave={async (payload) => {
            onChanged(await updateMyResponse(response.id, payload))
            setEditing(false)
            onNotice('Your response was updated.')
          }}
        />
      </div>
    )
  }

  return (
    <div className="sp-job-response">
      <div className="sp-job-response-head">
        <h3 className="sp-job-response-name">Your response</h3>
        <StatusBadge status={response.status} label={response.status_label} />
      </div>
      <p className="sp-job-message">{response.message}</p>
      <p className="sp-job-meta">
        Proposed price: {response.proposed_price ? formatAmount(response.proposed_price) : 'Not stated'}
        {' · '}Estimated time: {daysText(response.estimated_completion_days) ?? 'Not stated'}
        {' · '}Sent {formatStamp(response.created_at)}
      </p>
      <ErrorAlert message={error} className="mb-2" />
      {response.status === 'accepted' && <p className="mb-0"><strong>The customer accepted your response.</strong></p>}
      {response.status === 'declined' && <p className="mb-0 text-secondary">The customer did not accept this response.</p>}
      {pending && canChange && (
        confirming ? (
          <div className="sp-skill-confirm" role="group" aria-label="Withdraw your response?">
            <p className="mb-2">Withdraw your response? You won't be able to respond to this request again.</p>
            <button type="button" className="btn btn-primary btn-sm me-2" onClick={withdraw} disabled={busy}>{busy ? 'Withdrawing…' : 'Yes, withdraw'}</button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setConfirming(false)} disabled={busy}>Keep it</button>
          </div>
        ) : (
          <div className="sp-work-actions">
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setEditing(true)}>Edit response</button>
            <button type="button" className="btn btn-link btn-sm" onClick={() => setConfirming(true)}>Withdraw</button>
          </div>
        )
      )}
    </div>
  )
}

/** A request as a worker sees it. No customer name or contact details are shown. */
export default function WorkerRequestView({ job, onJobChanged, notice: initialNotice }) {
  const [notice, setNotice] = useState(initialNotice ?? null)
  const live = job.status === 'open' || job.status === 'pending'
  const backTo = job.request_type === 'direct' && job.is_assigned_to_me ? '/work/sent' : '/work/available'

  // Keep the response inside the job so one piece of state drives the page.
  const setResponse = (response) =>
    onJobChanged({ ...job, my_response: response, my_response_status: response.status, can_respond: false })

  return (
    <div className="container sp-editor">
      <p className="sp-job-back"><Link to={backTo}><i className="bi bi-arrow-left" aria-hidden="true"></i> Back to requests</Link></p>
      {notice && <SuccessNotice onDismiss={() => setNotice(null)}>{notice}</SuccessNotice>}

      <header className="sp-job-head">
        <div>
          <p className="sp-eyebrow">{job.request_type === 'direct' ? 'Sent to you' : 'Open request'}</p>
          <h1 className="sp-auth-title mb-2">{job.title}</h1>
        </div>
        <StatusBadge status={job.status} label={job.status_label} />
      </header>

      <dl className="sp-dl sp-job-facts">
        <div className="sp-dl-row"><dt>Skill</dt><dd>{job.skill.name} · {job.skill.category}</dd></div>
        <div className="sp-dl-row"><dt>Location</dt><dd>{job.location}</dd></div>
        <div className="sp-dl-row"><dt>Preferred date</dt><dd>{job.preferred_date ? formatDate(job.preferred_date) : 'Flexible'}</dd></div>
        <div className="sp-dl-row"><dt>Customer's budget</dt><dd>{budgetText(job.budget_min, job.budget_max)}</dd></div>
        <div className="sp-dl-row"><dt>Posted</dt><dd>{formatStamp(job.created_at)}</dd></div>
      </dl>
      <p className="sp-job-description">{job.description}</p>
      <RequestPhotos images={job.images} />

      {job.is_assigned_to_me && !live && (
        <section aria-labelledby="delivery-title" className="mt-5">
          <h2 id="delivery-title" className="sp-section-title">Delivering this job</h2>
          {job.can_submit_completion && (
            <>
              {(job.completions ?? []).length > 0 && (
                <p className="sp-job-meta">The customer did not accept your last submission. Put it right, then submit again.</p>
              )}
              <CompletionForm
                jobId={job.id}
                onSubmitted={(completion) => {
                  onJobChanged({
                    ...job,
                    status: 'awaiting_confirmation',
                    status_label: 'Awaiting confirmation',
                    can_submit_completion: false,
                    completions: [completion, ...(job.completions ?? [])],
                  })
                  setNotice('Your work was sent to the customer to confirm.')
                }}
              />
            </>
          )}
          {job.status === 'awaiting_confirmation' && (
            <p><strong>Waiting for the customer to confirm.</strong> Only they can mark the job completed.</p>
          )}
          {job.status === 'completed' && (
            <p><strong>The customer confirmed this job{job.completed_at ? ` on ${formatStamp(job.completed_at)}` : ''}.</strong></p>
          )}
          <CompletionHistory completions={job.completions} />
          {job.review && (
            <section aria-label="Customer feedback" className="mt-4">
              <h3 className="sp-section-title">Customer feedback</h3>
              <ul className="sp-review-list list-unstyled"><ReviewItem review={job.review} /></ul>
            </section>
          )}
        </section>
      )}

      {(job.my_response || !(job.is_assigned_to_me && !live)) && (
      <section aria-labelledby="respond-title" className="mt-5">
        <h2 id="respond-title" className="sp-section-title">{job.my_response ? 'Your response' : 'Respond to this request'}</h2>
        {job.my_response ? (
          <MyResponse response={job.my_response} canChange={live} onChanged={setResponse} onNotice={setNotice} />
        ) : job.can_respond ? (
          <ResponseForm
            submitLabel="Send response"
            onSave={async (payload) => {
              setResponse(await respondToJob(job.id, payload))
              setNotice('Your response was sent to the customer.')
            }}
          />
        ) : (
          <p className="sp-empty-text">This request is {job.status_label.toLowerCase()} and no longer takes responses.</p>
        )}
      </section>
      )}
    </div>
  )
}
