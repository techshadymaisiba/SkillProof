import { Link } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { getAvailableJobs, getJobsSentToMe } from '../api/jobs.js'
import { useResource } from '../api/useResource.js'
import { EmptyState, ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import RequestRow from '../jobs/RequestRow.jsx'

const MODES = {
  available: {
    key: 'jobs-available',
    load: getAvailableJobs,
    title: 'Available requests',
    intro: 'Open requests for skills on your profile. Add more skills to see more requests.',
    empty: 'No open requests match your skills right now.',
    emptyHelp: 'New requests appear here as customers publish them.',
  },
  sent: {
    key: 'jobs-sent',
    load: getJobsSentToMe,
    title: 'Requests sent to me',
    intro: 'Requests customers addressed to you personally. Only you can see these.',
    empty: 'Nobody has sent you a request yet.',
    emptyHelp: 'Customers can ask you directly from your public profile.',
  },
}

export default function WorkerRequests({ mode }) {
  const config = MODES[mode]
  const { status, data, error, reload } = useResource(config.key, config.load)

  if (status === 'loading') return <Loading fullPage label="Loading requests…" />
  if (status === 'error') {
    const noProfile = error?.response?.status === 404
    return (
      <div className="container sp-narrow py-5">
        {noProfile ? (
          <EmptyState icon="bi-person-badge" title="Create your profile first" actionTo="/profile" actionLabel="Set up my profile">
            Customers find you and your requests through your professional profile and skills.
          </EmptyState>
        ) : (
          <ErrorAlert message={parseApiError(error, { fallback: "We couldn't load requests." }).message} onRetry={reload} />
        )}
      </div>
    )
  }

  return (
    <div className="container sp-editor">
      <p className="sp-eyebrow">Worker</p>
      <h1 className="sp-auth-title">{config.title}</h1>
      <p className="sp-intro">{config.intro}</p>
      {data.length === 0 ? (
        <EmptyState icon="bi-inbox" title={config.empty}>
          {config.emptyHelp} <Link to="/profile">Review my skills</Link>
        </EmptyState>
      ) : (
        <ul className="sp-job-list list-unstyled">
          {data.map((job) => (
            <RequestRow key={job.id} job={job} extra={job.my_response_status ? `You responded (${job.my_response_status})` : null} />
          ))}
        </ul>
      )}
    </div>
  )
}
