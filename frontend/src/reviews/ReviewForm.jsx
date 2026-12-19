import { useState } from 'react'

import { parseApiError } from '../api/errors.js'
import { ErrorAlert } from '../components/ui/Feedback.jsx'
import { TextAreaField } from '../components/ui/FormFields.jsx'
import { LIMITS, validateReview } from '../jobs/jobUtils.js'

const LABELS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent']

/** Rating 1-5 (nothing is pre-selected) and a written review. `onSave({ rating, comment })` returns a promise. */
export default function ReviewForm({ initial, submitLabel = 'Submit review', onSave, onCancel }) {
  const [rating, setRating] = useState(initial?.rating ?? null)
  const [comment, setComment] = useState(initial?.comment ?? '')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const found = validateReview({ rating, comment })
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      await onSave({ rating, comment: comment.trim() })
    } catch (err) {
      const parsed = parseApiError(err, { fallback: "We couldn't save your review." })
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="sp-job-panel">
      <ErrorAlert message={formError} className="mb-3" />
      <fieldset className="sp-star-picker" aria-describedby={errors.rating ? 'review-rating-error' : undefined}>
        <legend>Your rating</legend>
        {LABELS.map((label, i) => {
          const value = i + 1
          return (
            <span key={value} className="sp-star-option">
              <input
                type="radio"
                name="review-rating"
                id={`review-rating-${value}`}
                value={value}
                checked={rating === value}
                onChange={() => setRating(value)}
                className="visually-hidden"
              />
              <label htmlFor={`review-rating-${value}`} title={label}>
                <i className={`bi ${rating !== null && value <= rating ? 'bi-star-fill' : 'bi-star'}`} aria-hidden="true"></i>
                <span className="visually-hidden">{value} {value === 1 ? 'star' : 'stars'}, {label}</span>
              </label>
            </span>
          )
        })}
      </fieldset>
      {errors.rating && (
        <div id="review-rating-error" className="sp-field-error mb-3"><i className="bi bi-exclamation-circle" aria-hidden="true"></i> {errors.rating}</div>
      )}
      <TextAreaField
        id="review-comment"
        label="Your review"
        rows={4}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        count={comment.length}
        limit={LIMITS.review}
        error={errors.comment}
        hint="Say what the work was like. Your first name is shown with your review."
      />
      <button type="submit" className="btn btn-primary me-2" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      {onCancel && <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={busy}>Cancel</button>}
    </form>
  )
}
