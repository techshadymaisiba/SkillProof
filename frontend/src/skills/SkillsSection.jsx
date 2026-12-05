import { useState } from 'react'

import { parseApiError } from '../api/errors.js'
import { addMySkill, getCategories, getMySkills, getSkills, removeMySkill, updateMySkill } from '../api/skills.js'
import { useResource } from '../api/useResource.js'
import { ErrorAlert, Loading, SuccessNotice } from '../components/ui/Feedback.jsx'
import { TextField } from '../components/ui/FormFields.jsx'
import { EXPERIENCE_MAX, PROFICIENCY_OPTIONS } from './constants.js'
import { describeSkill, groupWorkerSkills, parseExperience, sortWorkerSkills, validateExperience } from './skillUtils.js'

function ProficiencySelect({ id, value, onChange }) {
  return (
    <div className="mb-3">
      <label htmlFor={id} className="form-label">Level</label>
      <select id={id} className="form-select" value={value} onChange={onChange}>
        <option value="">Not specified</option>
        {PROFICIENCY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  )
}

/** One of the worker's skills, with inline edit and a two-step remove. */
function OwnSkill({ item, onChanged, onRemoved, onNotice }) {
  const [mode, setMode] = useState('view') // view | edit | confirm
  const [experience, setExperience] = useState(item.experience_years === null ? '' : String(item.experience_years))
  const [level, setLevel] = useState(item.proficiency_level)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [busy, setBusy] = useState(false)
  const meta = describeSkill(item)
  const name = item.skill.name

  async function save(event) {
    event.preventDefault()
    const problem = validateExperience(experience)
    if (problem) return setErrors({ experience_years: problem })
    setErrors({})
    setFormError(null)
    setBusy(true)
    try {
      const updated = await updateMySkill(item.id, {
        experience_years: parseExperience(experience),
        proficiency_level: level,
      })
      onChanged(updated)
      onNotice(`Updated “${name}”.`)
      setMode('view')
    } catch (error) {
      const parsed = parseApiError(error, { fallback: "We couldn't update this skill. Please try again." })
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
    }
    setBusy(false)
  }

  async function remove() {
    setBusy(true)
    setFormError(null)
    try {
      await removeMySkill(item.id)
      onRemoved(item.id)
      onNotice(`Removed “${name}”.`)
    } catch (error) {
      setFormError(parseApiError(error, { fallback: "We couldn't remove this skill. Please try again." }).message)
      setMode('view')
      setBusy(false)
    }
  }

  return (
    <li className="sp-own-skill">
      <div className="sp-own-skill-row">
        <div>
          <span className="sp-skill-name">{name}</span>
          {meta && <span className="sp-skill-meta">{meta}</span>}
        </div>
        {mode === 'view' && (
          <div className="sp-skill-actions">
            <button type="button" className="btn btn-link btn-sm" aria-label={`Edit ${name}`} onClick={() => setMode('edit')}>
              Edit
            </button>
            <button type="button" className="btn btn-link btn-sm" aria-label={`Remove ${name}`} onClick={() => setMode('confirm')}>
              Remove
            </button>
          </div>
        )}
      </div>

      {formError && mode === 'view' && <ErrorAlert message={formError} className="mt-2" />}

      {mode === 'confirm' && (
        <div className="sp-skill-confirm" role="group" aria-label={`Remove ${name}?`}>
          <p className="mb-2">Remove “{name}” from your profile?</p>
          <button type="button" className="btn btn-primary btn-sm me-2" onClick={remove} disabled={busy}>
            {busy ? 'Removing…' : 'Yes, remove it'}
          </button>
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setMode('view')} disabled={busy}>
            Keep it
          </button>
        </div>
      )}

      {mode === 'edit' && (
        <form className="sp-skill-edit" onSubmit={save} noValidate aria-label={`Edit ${name}`}>
          <ErrorAlert message={formError} />
          <div className="row">
            <TextField
              id={`exp-${item.id}`}
              label="Years of experience"
              type="number"
              inputMode="numeric"
              min="0"
              max={EXPERIENCE_MAX}
              className="col-12 col-sm-6"
              value={experience}
              onChange={(e) => setExperience(e.target.value)}
              error={errors.experience_years}
              hint="Optional."
            />
            <div className="col-12 col-sm-6">
              <ProficiencySelect id={`level-${item.id}`} value={level} onChange={(e) => setLevel(e.target.value)} />
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-sm me-2" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setMode('view')} disabled={busy}>
            Cancel
          </button>
        </form>
      )}
    </li>
  )
}

/** Pick a category, then a skill, then optionally add experience and a level. */
function AddSkill({ categories, ownedSkillIds, onAdded, onNotice }) {
  const [categoryId, setCategoryId] = useState('')
  const [skillId, setSkillId] = useState('')
  const [experience, setExperience] = useState('')
  const [level, setLevel] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [busy, setBusy] = useState(false)

  const catalogue = useResource(`category-skills-${categoryId || 'none'}`, () =>
    categoryId ? getSkills(categoryId) : Promise.resolve([]),
  )
  const available = catalogue.data ?? []
  const allAdded = available.length > 0 && available.every((s) => ownedSkillIds.has(s.id))

  function chooseCategory(event) {
    setCategoryId(event.target.value)
    setSkillId('')
    setErrors({})
    setFormError(null)
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const problem = validateExperience(experience)
    if (!skillId) return setErrors({ skill: 'Choose a skill to add.' })
    if (problem) return setErrors({ experience_years: problem })
    setErrors({})
    setFormError(null)

    const payload = { skill: Number(skillId), category: Number(categoryId) }
    const years = parseExperience(experience)
    if (years !== null) payload.experience_years = years
    if (level) payload.proficiency_level = level

    setBusy(true)
    try {
      const created = await addMySkill(payload)
      onAdded(created)
      onNotice(`Added “${created.skill.name}”.`)
      // Keep the category open so several skills can be added in a row.
      setSkillId('')
      setExperience('')
      setLevel('')
    } catch (error) {
      const parsed = parseApiError(error, { fallback: "We couldn't add this skill. Please try again." })
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
    }
    setBusy(false)
  }

  return (
    <form className="sp-add-skill" onSubmit={submit} noValidate aria-labelledby="add-skill-title">
      <h3 id="add-skill-title" className="sp-add-title">Add a skill</h3>
      <ErrorAlert message={formError} />

      <div className="mb-3">
        <label htmlFor="skill-category" className="form-label">Category</label>
        <select id="skill-category" className="form-select" value={categoryId} onChange={chooseCategory}>
          <option value="">Choose a category…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      {categoryId && catalogue.status === 'loading' && <Loading label="Loading skills…" />}
      {categoryId && catalogue.status === 'error' && (
        <ErrorAlert
          message={parseApiError(catalogue.error, { fallback: "We couldn't load the skills." }).message}
          onRetry={catalogue.reload}
        />
      )}

      {categoryId && catalogue.status === 'ready' && (
        <fieldset className="mb-3">
          <legend className="form-label">Skill</legend>
          {available.length === 0 && <p className="sp-empty-text">There are no skills in this category yet.</p>}
          {allAdded && <p className="sp-empty-text">You have added every skill in this category.</p>}
          <div className="sp-skill-options">
            {available.map((skill) => {
              const owned = ownedSkillIds.has(skill.id)
              const id = `skill-option-${skill.id}`
              return (
                <div className="form-check" key={skill.id}>
                  <input
                    id={id}
                    type="radio"
                    name="skill"
                    className="form-check-input"
                    value={skill.id}
                    checked={String(skill.id) === String(skillId)}
                    disabled={owned}
                    onChange={() => setSkillId(String(skill.id))}
                  />
                  <label htmlFor={id} className="form-check-label">
                    {skill.name}
                    {owned && <span className="sp-skill-meta"> (already added)</span>}
                  </label>
                </div>
              )
            })}
          </div>
          {errors.skill && (
            <div className="sp-field-error mt-2">
              <i className="bi bi-exclamation-circle" aria-hidden="true"></i> {errors.skill}
            </div>
          )}
        </fieldset>
      )}

      {skillId && (
        <>
          <p className="sp-side-text">Both of these are optional, and they are your own description. They are not verified.</p>
          <div className="row">
            <TextField
              id="new-skill-experience"
              label="Years of experience"
              type="number"
              inputMode="numeric"
              min="0"
              max={EXPERIENCE_MAX}
              className="col-12 col-sm-6"
              value={experience}
              onChange={(e) => setExperience(e.target.value)}
              error={errors.experience_years}
            />
            <div className="col-12 col-sm-6">
              <ProficiencySelect id="new-skill-level" value={level} onChange={(e) => setLevel(e.target.value)} />
              {errors.proficiency_level && <div className="sp-field-error">{errors.proficiency_level}</div>}
            </div>
          </div>
        </>
      )}

      <button type="submit" className="btn btn-primary" disabled={busy || !skillId}>
        {busy ? (
          <>
            <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
            Adding…
          </>
        ) : (
          'Add skill'
        )}
      </button>
    </form>
  )
}

/** The "Skills & Specializations" part of a worker's own profile page. */
export default function SkillsSection() {
  const mine = useResource('my-skills', getMySkills)
  const categories = useResource('skill-categories', getCategories)
  const [notice, setNotice] = useState(null)

  if (mine.status === 'loading' || categories.status === 'loading') {
    return (
      <section className="sp-form-section" aria-labelledby="skills-heading">
        <h2 id="skills-heading" className="sp-form-heading">Skills &amp; Specializations</h2>
        <Loading label="Loading your skills…" />
      </section>
    )
  }
  if (mine.status === 'error' || categories.status === 'error') {
    const error = mine.error ?? categories.error
    return (
      <section className="sp-form-section" aria-labelledby="skills-heading">
        <h2 id="skills-heading" className="sp-form-heading">Skills &amp; Specializations</h2>
        <ErrorAlert
          message={parseApiError(error, { fallback: "We couldn't load your skills." }).message}
          onRetry={() => {
            mine.reload()
            categories.reload()
          }}
        />
      </section>
    )
  }

  const list = mine.data
  const groups = groupWorkerSkills(list)
  const ownedSkillIds = new Set(list.map((item) => item.skill.id))

  const replace = (updated) => mine.update(sortWorkerSkills(list.map((i) => (i.id === updated.id ? updated : i))))
  const add = (created) => mine.update(sortWorkerSkills([...list, created]))
  const drop = (id) => mine.update(list.filter((i) => i.id !== id))

  return (
    <section className="sp-form-section sp-skills" aria-labelledby="skills-heading">
      <h2 id="skills-heading" className="sp-form-heading">Skills &amp; Specializations</h2>
      <p className="sp-side-text">
        Choose the services you offer. Skills are saved as you add them, so you don't need to save the
        profile form again. Experience and level are optional, and they are your own description.
      </p>

      {notice && <SuccessNotice onDismiss={() => setNotice(null)}>{notice}</SuccessNotice>}

      <h3 className="sp-skills-subtitle">Your skills</h3>
      {groups.length === 0 ? (
        <p className="sp-empty-text">You haven't added any skills yet. Choose a category below to start.</p>
      ) : (
        groups.map((group) => (
          <div className="sp-skill-group" key={group.category.id}>
            <h4 className="sp-skill-group-title">{group.category.name}</h4>
            <ul className="sp-skill-list">
              {group.items.map((item) => (
                <OwnSkill key={item.id} item={item} onChanged={replace} onRemoved={drop} onNotice={setNotice} />
              ))}
            </ul>
          </div>
        ))
      )}

      <AddSkill
        categories={categories.data}
        ownedSkillIds={ownedSkillIds}
        onAdded={add}
        onNotice={setNotice}
      />
    </section>
  )
}
