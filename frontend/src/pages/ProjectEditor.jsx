import { useParams } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { getMyProject } from '../api/portfolio.js'
import { getMySkills } from '../api/skills.js'
import { useResource } from '../api/useResource.js'
import { EmptyState, ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import ProjectWizard from '../portfolio/ProjectWizard.jsx'

/** Loads what the form needs (the worker's skills, and the project when editing), then shows it. */
export default function ProjectEditor() {
  const { id } = useParams()
  const skills = useResource('editor-skills', getMySkills)
  const project = useResource(`editor-project-${id ?? 'new'}`, () => (id ? getMyProject(id) : Promise.resolve(null)))

  if (skills.status === 'loading' || project.status === 'loading') return <Loading fullPage label="Loading…" />

  if (project.status === 'error' && project.error?.response?.status === 404) {
    return (
      <div className="container sp-narrow py-5">
        <EmptyState icon="bi-journal-x" title="We can't find that project" actionTo="/profile/portfolio" actionLabel="Back to my portfolio">
          It may have been deleted, or it may not be yours.
        </EmptyState>
      </div>
    )
  }
  const failed = skills.status === 'error' ? skills : project.status === 'error' ? project : null
  if (failed) {
    return (
      <div className="container sp-narrow py-5">
        <ErrorAlert
          message={parseApiError(failed.error, { fallback: "We couldn't load this page." }).message}
          onRetry={() => {
            skills.reload()
            project.reload()
          }}
        />
      </div>
    )
  }

  // key: start fresh if the person moves to a different project
  return <ProjectWizard key={id ?? 'new'} project={project.data} mySkills={skills.data} />
}
