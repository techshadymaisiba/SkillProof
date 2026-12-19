import { Link } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { getMyRequests } from '../api/jobs.js'
import { useResource } from '../api/useResource.js'
import { EmptyState, ErrorAlert, Loading, Notice } from '../components/ui/Feedback.jsx'
import RequestRow from '../jobs/RequestRow.jsx'

function rowExtra(job) {
  if (job.status === 'awaiting_confirmation') return 'Work submitted: please review'
  if (job.status === 'completed' || job.status === 'accepted') return null
  if (job.response_count) return `${job.response_count} ${job.response_count === 1 ? 'response' : 'responses'}`
  return 'No responses yet'
}

export default function MyRequests() {
  const { status, data, error, reload } = useResource('my-requests', getMyRequests)

  if (status === 'loading') return <Loading fullPage label="Loading your requests…" />
  if (status === 'error') {
    return (
      <div className="container sp-narrow py-5">
        <ErrorAlert message={parseApiError(error, { fallback: "We couldn't load your requests." }).message} onRetry={reload} />
      </div>
    )
  }

  const waiting = data.filter((job) => job.status === 'awaiting_confirmation')

  return (
    <div className="container sp-editor">
      <p className="sp-eyebrow">Customer</p>
      <div className="sp-portfolio-head">
        <h1 className="sp-auth-title">My requests</h1>
        {data.length > 0 && <Link to="/requests/new" className="btn btn-primary">Create a request</Link>}
      </div>
      {waiting.length > 0 && (
        <Notice variant="warning">
          <strong>{waiting.length === 1 ? '1 job is' : `${waiting.length} jobs are`} waiting for your confirmation.</strong>{' '}
          {waiting.map((job, i) => (
            <span key={job.id}>{i > 0 && ', '}<Link to={`/requests/${job.id}`}>{job.title}</Link></span>
          ))}
        </Notice>
      )}
      {data.length === 0 ? (
        <EmptyState icon="bi-clipboard-check" title="You haven't made a request yet" actionTo="/requests/new" actionLabel="Create a request">
          Describe the work you need and publish it for workers with the right skill, or open a worker's profile to ask them directly.
        </EmptyState>
      ) : (
        <ul className="sp-job-list list-unstyled">
          {data.map((job) => (
            <RequestRow
              key={job.id}
              job={job}
              extra={rowExtra(job)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
