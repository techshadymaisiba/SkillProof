import { useEffect, useRef, useState } from 'react'

import { parseApiError } from '../api/errors.js'
import { ErrorAlert, Notice } from '../components/ui/Feedback.jsx'
import { TextAreaField, TextField } from '../components/ui/FormFields.jsx'
import Avatar from './Avatar.jsx'
import { AVAILABILITY_OPTIONS, LIMITS, PHOTO_TYPES } from './constants.js'
import { buildPayload, initialValues, validatePhoto, validateProfile } from './profileForm.js'

/**
 * The professional profile form, used both to create a profile and to edit one.
 * `onSave(formData)` should resolve when the save worked and reject with the Axios error otherwise.
 */
export default function ProfileForm({ profile, onSave }) {
  const [values, setValues] = useState(() => initialValues(profile))
  const [photoFile, setPhotoFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [info, setInfo] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const errorRef = useRef(null)

  useEffect(() => {
    if (formError) errorRef.current?.focus()
  }, [formError])

  // Release the temporary preview address when it is replaced or the form goes away.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  const set = (name) => (event) => setValues((v) => ({ ...v, [name]: event.target.value }))

  function choosePhoto(event) {
    const file = event.target.files?.[0] ?? null
    if (!file) return
    const problem = validatePhoto(file)
    if (problem) {
      event.target.value = ''
      setErrors((e) => ({ ...e, profile_photo: problem }))
      return
    }
    setErrors((e) => ({ ...e, profile_photo: undefined }))
    setPhotoFile(file)
    setPreview(URL.createObjectURL(file))
    setRemovePhoto(false)
  }

  function clearPhoto() {
    if (photoFile) {
      // Undo a photo that has been chosen but not saved yet.
      setPhotoFile(null)
      setPreview(null)
      const input = document.getElementById('profile-photo')
      if (input) input.value = ''
    } else {
      setRemovePhoto(true)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return

    const found = validateProfile(values, photoFile)
    setErrors(found)
    setFormError(null)
    setInfo(null)
    if (Object.keys(found).length > 0) {
      setFormError('Please fix the highlighted fields.')
      return
    }

    const payload = buildPayload(values, profile, { photoFile, removePhoto })
    if (!payload) {
      setInfo('There are no changes to save.')
      return
    }

    setSubmitting(true)
    try {
      await onSave(payload)
    } catch (error) {
      const parsed = parseApiError(error, {
        fallback: "We couldn't save your profile. Please try again.",
      })
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
    }
    setSubmitting(false)
  }

  const savedPhoto = removePhoto ? null : profile?.profile_photo
  const shownPhoto = preview ?? savedPhoto
  const hasPhotoToRemove = Boolean(photoFile || savedPhoto)
  const displayName = values.professional_name.trim() || 'Your name'
  const verb = profile ? 'Save changes' : 'Create profile'

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Professional profile">
      <div ref={errorRef} tabIndex="-1" className="sp-focus-target">
        <ErrorAlert message={formError} />
      </div>
      {info && <Notice variant="info" onDismiss={() => setInfo(null)}>{info}</Notice>}

      <section className="sp-form-section" aria-labelledby="sec-photo">
        <h2 id="sec-photo" className="sp-form-heading">Photo</h2>
        <div className="sp-photo-row">
          <Avatar photo={shownPhoto} name={displayName} alt="Preview of your profile photo" size="md" />
          <div className="flex-grow-1">
            <label htmlFor="profile-photo" className="form-label">Profile photo</label>
            <input
              id="profile-photo"
              type="file"
              className={`form-control${errors.profile_photo ? ' is-invalid' : ''}`}
              accept={PHOTO_TYPES.join(',')}
              onChange={choosePhoto}
              aria-invalid={errors.profile_photo ? 'true' : undefined}
              aria-describedby={`profile-photo-hint${errors.profile_photo ? ' profile-photo-error' : ''}`}
            />
            <div id="profile-photo-hint" className="form-text">
              A clear photo of you. JPG, PNG or WebP, up to {LIMITS.photo_mb} MB.
            </div>
            {errors.profile_photo && (
              <div id="profile-photo-error" className="sp-field-error">
                <i className="bi bi-exclamation-circle" aria-hidden="true"></i> {errors.profile_photo}
              </div>
            )}
            {hasPhotoToRemove && (
              <button type="button" className="btn btn-link btn-sm px-0 mt-1" onClick={clearPhoto}>
                {photoFile ? 'Use no new photo' : 'Remove photo'}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="sp-form-section" aria-labelledby="sec-about">
        <h2 id="sec-about" className="sp-form-heading">About you</h2>
        <TextField
          id="profile-name"
          label="Professional name"
          value={values.professional_name}
          onChange={set('professional_name')}
          error={errors.professional_name}
          hint="The name customers know you by. It can be a business name."
          maxLength={LIMITS.professional_name + 20}
          autoComplete="organization"
          required
        />
        <TextField
          id="profile-headline"
          label="Headline"
          value={values.headline}
          onChange={set('headline')}
          error={errors.headline}
          hint="One line about what you do, for example “Certified electrical installation technician”."
        />
        <TextAreaField
          id="profile-bio"
          label="About your work"
          rows={7}
          value={values.bio}
          onChange={set('bio')}
          error={errors.bio}
          count={values.bio.length}
          limit={LIMITS.bio}
          hint="Your experience, the kind of jobs you take on, and how you work."
        />
      </section>

      <section className="sp-form-section" aria-labelledby="sec-work">
        <h2 id="sec-work" className="sp-form-heading">Work details</h2>
        <div className="row">
          <TextField
            id="profile-years"
            label="Years of experience"
            type="number"
            inputMode="numeric"
            min="0"
            max={LIMITS.years_max}
            className="col-12 col-sm-6"
            value={values.years_of_experience}
            onChange={set('years_of_experience')}
            error={errors.years_of_experience}
          />
          <TextField
            id="profile-location"
            label="Where you work"
            className="col-12 col-sm-6"
            value={values.location}
            onChange={set('location')}
            error={errors.location}
            hint="Your town or area."
            autoComplete="address-level2"
          />
        </div>

        <fieldset className="mb-3">
          <legend className="form-label">Availability</legend>
          <div className="row g-2">
            {AVAILABILITY_OPTIONS.map((option) => {
              const selected = values.availability_status === option.value
              return (
                <div className="col-12 col-md-4" key={option.value}>
                  <label className={`sp-choice sp-choice-compact${selected ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="availability_status"
                      value={option.value}
                      checked={selected}
                      onChange={set('availability_status')}
                      className="visually-hidden"
                    />
                    <span className="sp-choice-title">{option.label}</span>
                    <span className="sp-choice-text">{option.hint}</span>
                  </label>
                </div>
              )
            })}
          </div>
          {errors.availability_status && (
            <div className="sp-field-error mt-2">
              <i className="bi bi-exclamation-circle" aria-hidden="true"></i> {errors.availability_status}
            </div>
          )}
        </fieldset>
      </section>

      <section className="sp-form-section" aria-labelledby="sec-private">
        <h2 id="sec-private" className="sp-form-heading">
          Private contact <span className="sp-private-tag"><i className="bi bi-lock" aria-hidden="true"></i> Only you</span>
        </h2>
        <TextField
          id="profile-phone"
          label="Phone number"
          type="tel"
          value={values.phone_number}
          onChange={set('phone_number')}
          error={errors.phone_number}
          hint="Kept private. It is not shown on your public profile."
          autoComplete="tel"
        />
      </section>

      <button type="submit" className="btn btn-primary btn-lg sp-save" disabled={submitting}>
        {submitting ? (
          <>
            <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
            {photoFile ? 'Uploading photo…' : 'Saving…'}
          </>
        ) : (
          verb
        )}
      </button>
    </form>
  )
}
