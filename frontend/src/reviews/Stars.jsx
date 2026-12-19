/** A rating as stars. The words carry the meaning; the stars are decoration. */
export default function Stars({ value, className = '' }) {
  const stars = []
  for (let i = 1; i <= 5; i += 1) {
    const icon = value >= i ? 'bi-star-fill' : value >= i - 0.5 ? 'bi-star-half' : 'bi-star'
    stars.push(<i key={i} className={`bi ${icon}`} aria-hidden="true"></i>)
  }
  return (
    <span className={`sp-stars ${className}`}>
      {stars}
      <span className="visually-hidden">{value} out of 5</span>
    </span>
  )
}
