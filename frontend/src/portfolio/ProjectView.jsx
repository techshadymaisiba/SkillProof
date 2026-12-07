import ProtectedImage from './ProtectedImage.jsx'
import { formatDate, groupByCategory } from './projectForm.js'

/** One photograph: a local preview, an owner-only image, or a public image. */
function Photo({ image, alt }) {
  if (image.preview) return <img src={image.preview} alt={alt} className="sp-project-photo" />
  if (image.protected) return <ProtectedImage src={image.url} alt={alt} className="sp-project-photo" />
  return <img src={image.url} alt={alt} className="sp-project-photo" loading="lazy" />
}

/**
 * A project as visitors see it. Used for the public page and for the owner's preview,
 * so what they check is what is published. `image.protected` marks photographs that
 * need the owner's token to load.
 */
export default function ProjectView({ project, byline }) {
  const groups = groupByCategory(project.skills)

  return (
    <article className="sp-project">
      <header className="sp-project-head">
        <p className="sp-eyebrow">Selected work</p>
        <h1 className="sp-project-title">{project.title}</h1>
        <ul className="sp-profile-meta list-unstyled">
          <li><i className="bi bi-calendar3" aria-hidden="true"></i> Completed {formatDate(project.completion_date)}</li>
          {project.location && <li><i className="bi bi-geo-alt" aria-hidden="true"></i> {project.location}</li>}
          {byline && <li>{byline}</li>}
        </ul>
      </header>

      <section aria-labelledby="work-title" className="sp-project-section">
        <h2 id="work-title" className="sp-section-title">The work</h2>
        <p className="sp-bio">{project.description}</p>
      </section>

      <div className="row gy-4 sp-project-section">
        <section className="col-md-6" aria-labelledby="problem-title">
          <h2 id="problem-title" className="sp-section-title">The problem</h2>
          <p className="sp-bio">{project.problem_statement}</p>
        </section>
        <section className="col-md-6" aria-labelledby="solution-title">
          <h2 id="solution-title" className="sp-section-title">The solution</h2>
          <p className="sp-bio">{project.solution_description}</p>
        </section>
      </div>

      {groups.length > 0 && (
        <section aria-labelledby="used-title" className="sp-project-section">
          <h2 id="used-title" className="sp-section-title">Skills used</h2>
          {groups.map((group) => (
            <div className="sp-skill-group" key={group.category.id}>
              <h3 className="sp-skill-group-title">{group.category.name}</h3>
              <ul className="sp-skill-list">
                {group.skills.map((skill) => (
                  <li key={skill.id}><span className="sp-skill-name">{skill.name}</span></li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {project.images.length > 0 && (
        <section aria-labelledby="photos-title" className="sp-project-section">
          <h2 id="photos-title" className="sp-section-title">Photographs</h2>
          <div className="sp-project-photos">
            {project.images.map((image, index) => (
              <figure key={image.key ?? image.id} className="sp-project-figure">
                <Photo image={image} alt={image.caption || `Photograph ${index + 1} of ${project.title}`} />
                {image.caption && <figcaption>{image.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      )}

      <p className="sp-fineprint">
        This project was documented by the worker. It has not been independently verified.
      </p>
    </article>
  )
}
