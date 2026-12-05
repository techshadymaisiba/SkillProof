import { describeSkill } from './skillUtils.js'

/**
 * The public, read-only view: a worker's skills grouped by category.
 * `groups` comes straight from the public profile API; empty categories never arrive.
 */
export default function SkillsList({ groups }) {
  return (
    <section aria-labelledby="skills-title" className="sp-public-skills">
      <h2 id="skills-title" className="sp-section-title">Skills &amp; Specializations</h2>

      {groups.length === 0 ? (
        <p className="sp-empty-text">This worker hasn't listed any skills yet.</p>
      ) : (
        <>
          {groups.map((group) => (
            <div className="sp-skill-group" key={group.category.id}>
              <h3 className="sp-skill-group-title">{group.category.name}</h3>
              <ul className="sp-skill-list">
                {group.skills.map((skill) => {
                  const meta = describeSkill(skill)
                  return (
                    <li key={skill.id}>
                      <span className="sp-skill-name">{skill.name}</span>
                      {meta && <span className="sp-skill-meta">{meta}</span>}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
          <p className="sp-fineprint">
            Experience and level are described by the worker and have not been independently verified.
          </p>
        </>
      )}
    </section>
  )
}
