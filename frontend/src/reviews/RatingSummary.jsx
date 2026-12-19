import Stars from './Stars.jsx'

/** Average and count from the server. With no reviews it says so; it never invents a rating. */
export default function RatingSummary({ average, count }) {
  if (!count || average === null || average === undefined) {
    return <span className="sp-rating sp-rating-none">No ratings yet.</span>
  }
  return (
    <span className="sp-rating">
      <Stars value={average} />
      <strong>{average.toFixed(1)}</strong>
      <span className="sp-rating-count">({count} {count === 1 ? 'review' : 'reviews'})</span>
    </span>
  )
}
