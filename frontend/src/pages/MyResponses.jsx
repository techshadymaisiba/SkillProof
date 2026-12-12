import { Link } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { getMyResponses } from '../api/jobs.js'
import { useResource } from '../api/useResource.js'
import { EmptyState, ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import StatusBadge from '../jobs/StatusBadge.jsx'
import { daysText, formatAmount, formatStamp } from '../jobs/jobUtils.js'

export default function MyResponses() {
  const { status, data, error, reload } = useResource('my-responses', getMyResponses)

  if (status === 'loading') return <Loading fullPage label="Loading your responses…" />
  if (status === 'error') {
    return (
      <div className="container sp-narrow py-5">
        <ErrorAlert message={parseApiError(error, { fallback: "We couldn't load your responses." }).message} onRetry={reload} />
      </div>
    )
  }

  return (
    <div className="container sp-editor">
      <p className="sp-eyebrow">Worker</p>
      <h1 className="sp-auth-title">My responses</h1>
      {data.length === 0 ? (
        <EmptyState icon="bi-chat-left-text" title="You haven't responded to a request yet" actionTo="/work/available" actionLabel="Browse available requests">
          Responses you send, and what the customer decides, are listed here.
        </EmptyState>
      ) : (
        <ul className="sp-job-list list-unstyled">
          {data.map((response) => (
            <li className="sp-job-row" key={response.id}>
              <div className="sp-job-row-main">
                <h2 className="sp-job-title"><Link to={`/requests/${response.job_request}`}>{response.request.title}</Link></h2>
                <p className="sp-job-meta">
                  {response.request.skill.name} · {response.request.location} · Request is {response.request.status_label.toLowerCase()}
                </p>
                <p className="sp-job-meta">
                  Your price: {response.proposed_price ? formatAmount(response.proposed_price) : 'Not stated'}
                  {' · '}Estimated time: {daysText(response.estimated_completion_days) ?? 'Not stated'}
                  {' · '}Sent {formatStamp(response.created_at)}
                </p>
              </div>
              <div className="sp-job-row-side">
                <StatusBadge status={response.status} label={response.status_label} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
