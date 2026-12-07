import { Link } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { getWorkerPortfolio } from '../api/portfolio.js'
import { useResource } from '../api/useResource.js'
import { ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import { formatDate } from './projectForm.js'

/** "Selected Work": a worker's public projects, on their public profile. */
export default function SelectedWork({ workerId }) {
  const { status, data, error, reload } = useResource(`selected-work-${workerId}`, () => getWorkerPortfolio(workerId))

  return (
    <section aria-labelledby="work-heading" className="sp-selected-work">
      <h2 id="work-heading" className="sp-section-title">Selected Work</h2>

      {status === 'loading' && <Loading label="Loading projects…" />}
      {status === 'error' && (
        <ErrorAlert message={parseApiError(error, { fallback: "We couldn't load this worker's projects." }).message} onRetry={reload} />
      )}
      {status === 'ready' && data.length === 0 && <p className="sp-empty-text">No public projects yet.</p>}

      {status === 'ready' && data.length > 0 && (
        <ul className="sp-work-grid list-unstyled">
          {data.map((project) => (
            <li key={project.id} className="sp-work-card">
              {project.cover_image ? (
                <img src={project.cover_image} alt="" className="sp-work-card-image" loading="lazy" />
              ) : (
                <div className="sp-work-card-image sp-photo-placeholder" aria-hidden="true"><i className="bi bi-image"></i></div>
              )}
              <div className="sp-work-card-body">
                <p className="sp-work-meta">
                  {formatDate(project.completion_date)}{project.location && ` · ${project.location}`}
                </p>
                <h3 className="sp-work-card-title">
                  <Link to={`/workers/${workerId}/portfolio/${project.id}`} className="sp-card-link">{project.title}</Link>
                </h3>
                <p className="sp-work-summary">{project.summary}</p>
                {project.skills.length > 0 && (
                  <p className="sp-work-skills">
                    <span className="visually-hidden">Skills: </span>
                    {project.skills.slice(0, 3).map((s) => s.name).join(' · ')}
                    {project.skills.length > 3 && ` · +${project.skills.length - 3} more`}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
