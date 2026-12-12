import { TextAreaField, TextField } from '../components/ui/FormFields.jsx'
import { LIMITS, todayISO } from './jobUtils.js'

/**
 * The fields a customer can edit on a request. Shared by the create page and the edit form.
 * Skill (and worker) are chosen by the parent on the create page and cannot change afterwards.
 */
export default function RequestDetailsFields({ values, errors, onChange, idPrefix = 'req' }) {
  return (
    <>
      <TextField
        id={`${idPrefix}-title`}
        label="Title"
        value={values.title}
        onChange={onChange('title')}
        maxLength={LIMITS.title + 20}
        error={errors.title}
        hint="e.g. Repair faulty kitchen wiring"
        required
      />
      <TextAreaField
        id={`${idPrefix}-description`}
        label="What needs doing?"
        rows={5}
        value={values.description}
        onChange={onChange('description')}
        count={values.description.length}
        limit={LIMITS.description}
        error={errors.description}
        hint="Describe the problem, what you have noticed and anything that affects access."
        required
      />
      <TextField
        id={`${idPrefix}-location`}
        label="Where is the work?"
        value={values.location}
        onChange={onChange('location')}
        error={errors.location}
        hint="A town or neighbourhood is enough. Don't put your full address here."
        required
      />
      <TextField
        id={`${idPrefix}-date`}
        label="Preferred date (optional)"
        type="date"
        min={todayISO()}
        value={values.preferred_date}
        onChange={onChange('preferred_date')}
        error={errors.preferred_date}
      />
      <fieldset className="mb-3">
        <legend className="form-label">Budget (optional)</legend>
        <p className="form-text mt-0">You don't have to share a budget. Workers will propose their own price.</p>
        <div className="row">
          <div className="col-sm-6">
            <TextField
              id={`${idPrefix}-budget-min`}
              label="From"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={values.budget_min}
              onChange={onChange('budget_min')}
              error={errors.budget_min}
            />
          </div>
          <div className="col-sm-6">
            <TextField
              id={`${idPrefix}-budget-max`}
              label="To"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={values.budget_max}
              onChange={onChange('budget_max')}
              error={errors.budget_max}
            />
          </div>
        </div>
      </fieldset>
    </>
  )
}
