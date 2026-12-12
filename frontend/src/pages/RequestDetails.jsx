import { useLocation, useParams } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { getJob } from '../api/jobs.js'
import { useResource } from '../api/useResource.js'
import { ROLES } from '../auth/roles.js'
import { useAuth } from '../auth/useAuth.js'
import { EmptyState, ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import CustomerRequestView from '../jobs/CustomerRequestView.jsx'
import WorkerRequestView from '../jobs/WorkerRequestView.jsx'

/** One address for both roles: the backend returns the customer's or the worker's view. */
export default function RequestDetails() {
  const { id } = useParams()
  const { user } = useAuth()
  const location = useLocation()
  const { status, data, error, reload, update } = useResource(`job-${id}`, () => getJob(id))

  if (status === 'loading') return <Loading fullPage label="Loading request…" />
  if (status === 'error') {
    const missing = error?.response?.status === 404
    return (
      <div className="container sp-narrow py-5">
        {missing ? (
          <EmptyState icon="bi-search" title="This request isn't available" actionTo={user?.role === ROLES.WORKER ? '/work/available' : '/requests'} actionLabel="Back to requests">
            It may have been cancelled or taken, or it may not be visible to your account.
          </EmptyState>
        ) : (
          <ErrorAlert message={parseApiError(error, { fallback: "We couldn't load this request." }).message} onRetry={reload} />
        )}
      </div>
    )
  }

  const { notice, warning } = location.state ?? {}
  return user.role === ROLES.WORKER ? (
    <WorkerRequestView job={data} onJobChanged={update} notice={notice} />
  ) : (
    <CustomerRequestView job={data} onJobChanged={update} notice={notice} warning={warning} />
  )
}
