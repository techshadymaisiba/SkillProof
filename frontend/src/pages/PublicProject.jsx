import { Link, useParams } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { getPublicProject } from '../api/portfolio.js'
import { useResource } from '../api/useResource.js'
import { EmptyState, ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import ProjectView from '../portfolio/ProjectView.jsx'

export default function PublicProject() {
  const { workerId, projectId } = useParams()
  const { status, data: project, error, reload } = useResource(`public-project-${projectId}`, () => getPublicProject(projectId))

  if (status === 'loading') return <Loading fullPage label="Loading project…" />

  // A project is only shown under the worker it belongs to.
  const missing = status === 'error' ? error?.response?.status === 404 : String(project.worker.id) !== String(workerId)
  if (missing) {
    return (
      <div className="container sp-narrow py-5">
        <EmptyState icon="bi-journal-x" title="This project isn't available" actionTo={`/workers/${workerId}`} actionLabel="Back to the profile">
          It may have been removed, or the link may be wrong.
        </EmptyState>
      </div>
    )
  }
  if (status === 'error') {
    return (
      <div className="container sp-narrow py-5">
        <ErrorAlert message={parseApiError(error, { fallback: "We couldn't load this project." }).message} onRetry={reload} />
      </div>
    )
  }

  return (
    <div className="container sp-project-page">
      <p className="sp-back">
        <Link to={`/workers/${project.worker.id}`}><i className="bi bi-arrow-left" aria-hidden="true"></i> {project.worker.professional_name}</Link>
      </p>
      <ProjectView project={project} byline={<>By <Link to={`/workers/${project.worker.id}`}>{project.worker.professional_name}</Link></>} />
    </div>
  )
}
