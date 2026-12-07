import { Link } from 'react-router-dom'

import { ErrorAlert, Notice } from '../components/ui/Feedback.jsx'
import { TextAreaField, TextField } from '../components/ui/FormFields.jsx'
import { groupWorkerSkills } from '../skills/skillUtils.js'
import ProtectedImage from './ProtectedImage.jsx'
import ProjectView from './ProjectView.jsx'
import { LIMITS, PHOTO_TYPES, STEPS, VISIBILITY_OPTIONS, todayISO } from './projectForm.js'

export function StepIndicator({ step }) {
  return (
    <ol className="sp-steps-bar" aria-label="Progress">
      {STEPS.map((name, index) => (
        <li
          key={name}
          className={index === step ? 'is-current' : index < step ? 'is-done' : ''}
          aria-current={index === step ? 'step' : undefined}
        >
          <span className="sp-steps-number" aria-hidden="true">{index + 1}</span>
          <span>{name}</span>
        </li>
      ))}
    </ol>
  )
}

export function ProjectStep({ values, errors, set }) {
  return (
    <>
      <TextField
        id="project-title"
        label="Project title"
        value={values.title}
        onChange={set('title')}
        error={errors.title}
        hint="For example “Rewiring a three-bedroom house”."
        required
      />
      <TextAreaField
        id="project-description"
        label="Description"
        rows={5}
        value={values.description}
        onChange={set('description')}
        error={errors.description}
        count={values.description.length}
        limit={LIMITS.description}
        hint="What work did you do?"
      />
      <TextAreaField
        id="project-problem"
        label="The problem or task"
        rows={4}
        value={values.problem_statement}
        onChange={set('problem_statement')}
        error={errors.problem_statement}
        count={values.problem_statement.length}
        limit={LIMITS.problem_statement}
        hint="What needed fixing, building or solving?"
      />
      <TextAreaField
        id="project-solution"
        label="The solution you provided"
        rows={4}
        value={values.solution_description}
        onChange={set('solution_description')}
        error={errors.solution_description}
        count={values.solution_description.length}
        limit={LIMITS.solution_description}
        hint="How did you solve it?"
      />
    </>
  )
}

export function DetailsStep({ values, errors, set, mySkills, toggleSkill }) {
  const groups = groupWorkerSkills(mySkills)
  return (
    <>
      <div className="row">
        <TextField
          id="project-date"
          label="Completion date"
          type="date"
          max={todayISO()}
          className="col-12 col-sm-6"
          value={values.completion_date}
          onChange={set('completion_date')}
          error={errors.completion_date}
          required
        />
        <TextField
          id="project-location"
          label="Location (optional)"
          className="col-12 col-sm-6"
          value={values.location}
          onChange={set('location')}
          error={errors.location}
          hint="A town or area. Avoid exact addresses."
        />
      </div>

      <fieldset className="mb-3">
        <legend className="form-label">Skills used (optional)</legend>
        {groups.length === 0 ? (
          <Notice variant="info">
            You can link a project to the skills on your profile, but you haven't added any yet.{' '}
            <Link to="/profile">Add skills to your profile</Link>.
          </Notice>
        ) : (
          <>
            <p className="sp-side-text">Only skills from your own profile can be linked.</p>
            {groups.map((group) => (
              <div className="sp-skill-group" key={group.category.id}>
                <h3 className="sp-skill-group-title">{group.category.name}</h3>
                <div className="sp-skill-options">
                  {group.items.map((item) => {
                    const id = `project-skill-${item.skill.id}`
                    return (
                      <div className="form-check" key={item.id}>
                        <input
                          id={id}
                          type="checkbox"
                          className="form-check-input"
                          checked={values.skill_ids.includes(item.skill.id)}
                          onChange={() => toggleSkill(item.skill.id)}
                        />
                        <label htmlFor={id} className="form-check-label">{item.skill.name}</label>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </>
        )}
      </fieldset>
    </>
  )
}

export function PhotosStep({ items, onAdd, onCaption, onRemove, problems }) {
  const visible = items.filter((item) => !item.removed)
  const full = visible.length >= LIMITS.images
  return (
    <>
      <p className="sp-side-text">
        Photographs show the work better than words. Add up to {LIMITS.images}, JPG, PNG or WebP, each up
        to {LIMITS.photo_mb} MB. Location data stored in photographs is removed when they are saved.
      </p>

      <div className="mb-3">
        <label htmlFor="project-photos" className="form-label">Add photographs</label>
        <input
          id="project-photos"
          type="file"
          multiple
          className="form-control"
          accept={PHOTO_TYPES.join(',')}
          disabled={full}
          onChange={(event) => {
            onAdd([...event.target.files])
            event.target.value = ''
          }}
          aria-describedby="project-photos-count"
        />
        <div id="project-photos-count" className="form-text" aria-live="polite">
          {visible.length} of {LIMITS.images} photographs{full ? '. That is the most a project can have.' : '.'}
        </div>
      </div>

      {problems.length > 0 && (
        <div className="sp-field-error mb-3" role="alert">
          {problems.map((problem) => (
            <div key={problem}><i className="bi bi-exclamation-circle" aria-hidden="true"></i> {problem}</div>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="sp-empty-text">No photographs yet. A project can be saved without them.</p>
      ) : (
        <ul className="sp-photo-items list-unstyled">
          {visible.map((item, index) => (
            <li key={item.key} className={item.status === 'error' ? 'has-error' : ''}>
              {item.kind === 'new' ? (
                <img src={item.preview} alt={`Preview of photograph ${index + 1}`} className="sp-photo-thumb" />
              ) : (
                <ProtectedImage src={item.url} alt={`Photograph ${index + 1}`} className="sp-photo-thumb" />
              )}
              <div className="sp-photo-fields">
                <TextField
                  id={`caption-${item.key}`}
                  label={`Caption for photograph ${index + 1} (optional)`}
                  value={item.caption}
                  maxLength={LIMITS.caption}
                  onChange={(e) => onCaption(item.key, e.target.value)}
                  error={item.error}
                />
                {item.status === 'uploading' && (
                  <progress max="100" value={item.progress ?? 0} aria-label={`Uploading photograph ${index + 1}`} />
                )}
                {item.status === 'done' && <span className="sp-photo-done"><i className="bi bi-check2" aria-hidden="true"></i> Uploaded</span>}
                <button
                  type="button"
                  className="btn btn-link btn-sm px-0"
                  onClick={() => onRemove(item.key)}
                  aria-label={`Remove photograph ${index + 1}`}
                  disabled={item.status === 'uploading'}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export function ReviewStep({ values, set, preview, phase, isEditing }) {
  return (
    <>
      <fieldset className="mb-4">
        <legend className="form-label">Who can see this project?</legend>
        <div className="row g-2">
          {VISIBILITY_OPTIONS.map((option) => {
            const selected = values.visibility === option.value
            return (
              <div className="col-12 col-md-6" key={option.value}>
                <label className={`sp-choice sp-choice-compact${selected ? ' is-selected' : ''}`}>
                  <input
                    type="radio"
                    name="visibility"
                    value={option.value}
                    checked={selected}
                    onChange={set('visibility')}
                    className="visually-hidden"
                  />
                  <span className="sp-choice-title">{option.label}</span>
                  <span className="sp-choice-text">{option.hint}</span>
                </label>
              </div>
            )
          })}
        </div>
      </fieldset>

      <div className="sp-preview">
        <p className="sp-preview-banner">
          <i className={`bi ${values.visibility === 'public' ? 'bi-eye' : 'bi-eye-slash'}`} aria-hidden="true"></i>{' '}
          {values.visibility === 'public'
            ? 'Preview: this is how visitors will see the project.'
            : 'Preview: only you will see this project while it is private.'}
        </p>
        <ProjectView project={preview} />
      </div>

      {phase.state === 'saving' && (
        <div className="sp-saving" role="status" aria-live="polite">
          <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
          {phase.message}
        </div>
      )}
      {phase.state === 'error' && <ErrorAlert message={phase.message} />}
      <span className="visually-hidden">{isEditing ? 'Editing an existing project' : 'Creating a new project'}</span>
    </>
  )
}
