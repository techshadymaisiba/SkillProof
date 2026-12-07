import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { deleteMyProject, getMyProjects, updateMyProject } from '../api/portfolio.js'
import { useResource } from '../api/useResource.js'
import { EmptyState, ErrorAlert, Loading, SuccessNotice } from '../components/ui/Feedback.jsx'
import ProtectedImage from '../portfolio/ProtectedImage.jsx'
import { formatDate } from '../portfolio/projectForm.js'

function ProjectRow({ project, onChanged, onRemoved, onNotice }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const isPublic = project.visibility === 'public'

  async function toggleVisibility() {
    setBusy(true)
    setError(null)
    try {
      const updated = await updateMyProject(project.id, { visibility: isPublic ? 'private' : 'public' })
      onChanged(project.id, { visibility: updated.visibility, visibility_label: updated.visibility_label })
      onNotice(`“${project.title}” is now ${updated.visibility}.`)
    } catch (e) {
      setError(parseApiError(e, { fallback: "We couldn't change who can see this project." }).message)
    }
    setBusy(false)
  }

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await deleteMyProject(project.id)
      onRemoved(project.id)
      onNotice(`“${project.title}” was deleted.`)
    } catch (e) {
      setError(parseApiError(e, { fallback: "We couldn't delete this project." }).message)
      setConfirming(false)
      setBusy(false)
    }
  }

  return (
    <li className="sp-work-row">
      {project.cover_image ? (
        <ProtectedImage src={project.cover_image} alt={`Cover photograph of ${project.title}`} className="sp-work-cover" />
      ) : (
        <div className="sp-work-cover sp-photo-placeholder" role="img" aria-label="No photographs yet">
          <i className="bi bi-image" aria-hidden="true"></i>
        </div>
      )}

      <div className="sp-work-body">
        <div className="sp-work-title-line">
          <h2 className="sp-work-title">{project.title}</h2>
          <span className={`sp-visibility sp-visibility-${project.visibility}`}>
            <i className={`bi ${isPublic ? 'bi-eye' : 'bi-eye-slash'}`} aria-hidden="true"></i> {project.visibility_label}
          </span>
        </div>
        <p className="sp-work-meta">
          Completed {formatDate(project.completion_date)}
          {project.location && ` · ${project.location}`}
          {` · ${project.image_count} ${project.image_count === 1 ? 'photograph' : 'photographs'}`}
        </p>
        <p className="sp-work-summary">{project.summary}</p>
        {project.skills.length > 0 && (
          <p className="sp-work-skills"><span className="visually-hidden">Skills: </span>{project.skills.map((s) => s.name).join(' · ')}</p>
        )}

        {error && <ErrorAlert message={error} className="mt-2" />}

        {confirming ? (
          <div className="sp-skill-confirm" role="group" aria-label={`Delete ${project.title}?`}>
            <p className="mb-2">Delete “{project.title}” and its photographs? This can't be undone.</p>
            <button type="button" className="btn btn-primary btn-sm me-2" onClick={remove} disabled={busy}>
              {busy ? 'Deleting…' : 'Yes, delete it'}
            </button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setConfirming(false)} disabled={busy}>
              Keep it
            </button>
          </div>
        ) : (
          <div className="sp-work-actions">
            <Link to={`/profile/portfolio/${project.id}/edit`} className="btn btn-outline-primary btn-sm" aria-label={`Edit ${project.title}`}>Edit</Link>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={toggleVisibility} disabled={busy} aria-label={`${isPublic ? 'Make private' : 'Make public'}: ${project.title}`}>
              {isPublic ? 'Make private' : 'Make public'}
            </button>
            <button type="button" className="btn btn-link btn-sm" onClick={() => setConfirming(true)} aria-label={`Delete ${project.title}`}>
              Delete
            </button>
          </div>
        )}
      </div>
    </li>
  )
}

export default function MyPortfolio() {
  const { status, data, error, reload, update } = useResource('my-projects', getMyProjects)
  const location = useLocation()
  const [notice, setNotice] = useState(location.state?.notice ?? null)

  if (status === 'loading') return <Loading fullPage label="Loading your portfolio…" />
  if (status === 'error') {
    return (
      <div className="container sp-narrow py-5">
        <ErrorAlert message={parseApiError(error, { fallback: "We couldn't load your portfolio." }).message} onRetry={reload} />
      </div>
    )
  }

  const change = (id, changes) => update(data.map((p) => (p.id === id ? { ...p, ...changes } : p)))
  const drop = (id) => update(data.filter((p) => p.id !== id))

  return (
    <div className="container sp-editor">
      <p className="sp-eyebrow">Professional profile</p>
      <div className="sp-portfolio-head">
        <h1 className="sp-auth-title">My portfolio</h1>
        {data.length > 0 && <Link to="/profile/portfolio/new" className="btn btn-primary">Add a project</Link>}
      </div>
      <p className="sp-intro">
        Document projects you have completed. Public projects appear on your profile under Selected Work.
        Private projects, and their photographs, are visible only to you. <Link to="/profile">Back to my profile</Link>
      </p>

      {notice && <SuccessNotice onDismiss={() => setNotice(null)}>{notice}</SuccessNotice>}

      {data.length === 0 ? (
        <EmptyState icon="bi-journal-richtext" title="Your work deserves to be seen." actionTo="/profile/portfolio/new" actionLabel="Add your first project">
          Start documenting projects you've completed. Add photographs and explain the skills you used to
          build a portfolio of practical experience.
        </EmptyState>
      ) : (
        <ul className="sp-work-list list-unstyled">
          {data.map((project) => (
            <ProjectRow key={project.id} project={project} onChanged={change} onRemoved={drop} onNotice={setNotice} />
          ))}
        </ul>
      )}
    </div>
  )
}
