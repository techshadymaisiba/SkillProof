import ProtectedImage from '../portfolio/ProtectedImage.jsx'
import { formatStamp } from './jobUtils.js'

/** Every time the worker said the job was finished, newest first, with the customer's answer. */
export default function CompletionHistory({ completions, heading = 'Completion history' }) {
  if (!completions?.length) return null
  return (
    <section aria-label={heading} className="mt-4">
      <h3 className="sp-section-title">{heading}</h3>
      <ul className="sp-completion-list list-unstyled">
        {completions.map((c) => (
          <li key={c.id} className={`sp-completion sp-completion-${c.status}`}>
            <p className="sp-job-meta mb-1">
              <strong>Submitted {formatStamp(c.submitted_at)}</strong> · {c.status_label}
              {c.responded_at && ` · answered ${formatStamp(c.responded_at)}`}
            </p>
            <p className="sp-job-message">{c.description}</p>
            {c.images.length > 0 && (
              <ul className="sp-job-photos list-unstyled" aria-label="Photographs of the finished work">
                {c.images.map((image, i) => (
                  <li key={image.id}>
                    <ProtectedImage src={image.url} alt={`Finished work photograph ${i + 1}`} className="sp-job-photo" />
                  </li>
                ))}
              </ul>
            )}
            {c.status === 'rejected' && c.rejection_reason && (
              <p className="sp-completion-reason"><strong>Why it was not accepted:</strong> {c.rejection_reason}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
