import { useState } from 'react'

import { parseApiError } from '../api/errors.js'
import { getWorkerReviews } from '../api/workers.js'
import { useResource } from '../api/useResource.js'
import { ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import { formatStamp } from '../jobs/jobUtils.js'
import Stars from './Stars.jsx'

/** One review: rating, words, first name (or "Customer"), skill and date. */
export function ReviewItem({ review }) {
  return (
    <li className="sp-review">
      <div className="sp-review-head">
        <Stars value={review.rating} />
        <span className="sp-review-who">{review.reviewer_name}</span>
        <span className="sp-job-meta mb-0">{review.skill} · {formatStamp(review.created_at)}</span>
      </div>
      <p className="sp-review-text">{review.comment}</p>
    </li>
  )
}

/** A worker's public reviews, newest first, with "Show more" for further pages. */
export default function ReviewList({ workerId }) {
  const first = useResource(`reviews-${workerId}`, () => getWorkerReviews(workerId, 1))
  const [more, setMore] = useState({ items: [], next: undefined, page: 1 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  if (first.status === 'loading') return <Loading label="Loading reviews…" />
  if (first.status === 'error') {
    return <ErrorAlert message={parseApiError(first.error, { fallback: "We couldn't load reviews." }).message} onRetry={first.reload} />
  }

  const items = [...first.data.results, ...more.items]
  const hasNext = more.next === undefined ? Boolean(first.data.next) : Boolean(more.next)

  async function showMore() {
    setBusy(true)
    setError(null)
    try {
      const page = more.page + 1
      const data = await getWorkerReviews(workerId, page)
      setMore({ items: [...more.items, ...data.results], next: data.next, page })
    } catch (err) {
      setError(parseApiError(err, { fallback: "We couldn't load more reviews." }).message)
    }
    setBusy(false)
  }

  if (items.length === 0) return <p className="sp-empty-text">No reviews yet.</p>
  return (
    <>
      <ul className="sp-review-list list-unstyled">
        {items.map((review) => <ReviewItem key={review.id} review={review} />)}
      </ul>
      <ErrorAlert message={error} className="mb-2" />
      {hasNext && (
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={showMore} disabled={busy}>
          {busy ? 'Loading…' : 'Show more reviews'}
        </button>
      )}
    </>
  )
}
