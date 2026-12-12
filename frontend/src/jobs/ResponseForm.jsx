import { useState } from 'react'

import { parseApiError } from '../api/errors.js'
import { ErrorAlert } from '../components/ui/Feedback.jsx'
import { TextAreaField, TextField } from '../components/ui/FormFields.jsx'
import { LIMITS, validateResponse } from './jobUtils.js'

/** A worker's reply: message, optional price, optional estimated days. `onSave(payload)` returns a promise. */
export default function ResponseForm({ initial, submitLabel, onSave, onCancel, idPrefix = 'resp' }) {
  const [values, setValues] = useState({
    message: initial?.message ?? '',
    proposed_price: initial?.proposed_price ?? '',
    estimated_completion_days: initial?.estimated_completion_days ?? '',
  })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [busy, setBusy] = useState(false)

  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    const found = validateResponse(values)
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length) return
    const payload = { message: values.message.trim() }
    payload.proposed_price = values.proposed_price === '' ? null : values.proposed_price
    payload.estimated_completion_days = values.estimated_completion_days === '' ? null : Number(values.estimated_completion_days)
    setBusy(true)
    try {
      await onSave(payload)
    } catch (err) {
      const parsed = parseApiError(err, { fallback: "We couldn't send your response." })
      setErrors(parsed.fieldErrors)
      setFormError(parsed.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <ErrorAlert message={formError} className="mb-3" />
      <TextAreaField
        id={`${idPrefix}-message`}
        label="Message to the customer"
        rows={4}
        value={values.message}
        onChange={set('message')}
        count={values.message.length}
        limit={LIMITS.message}
        error={errors.message}
        hint="Say how you would approach the job and anything you need to know first."
      />
      <div className="row">
        <div className="col-sm-6">
          <TextField
            id={`${idPrefix}-price`}
            label="Proposed price (optional)"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={values.proposed_price}
            onChange={set('proposed_price')}
            error={errors.proposed_price}
          />
        </div>
        <div className="col-sm-6">
          <TextField
            id={`${idPrefix}-days`}
            label="Estimated days to complete (optional)"
            type="number"
            min="1"
            max="365"
            step="1"
            value={values.estimated_completion_days}
            onChange={set('estimated_completion_days')}
            error={errors.estimated_completion_days}
          />
        </div>
      </div>
      <button type="submit" className="btn btn-primary me-2" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </button>
      {onCancel && (
        <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      )}
    </form>
  )
}
