function initials(name) {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
  return letters.toUpperCase() || '?'
}

/** A worker's photo, or their initials when there is none. size: 'md' | 'lg' */
export default function Avatar({ photo, name, alt, size = 'lg' }) {
  if (photo) {
    return <img className={`sp-avatar sp-avatar-${size}`} src={photo} alt={alt ?? `Photo of ${name}`} />
  }
  return (
    <div
      className={`sp-avatar sp-avatar-${size} sp-avatar-empty`}
      role="img"
      aria-label={`${name}, no profile photo yet`}
    >
      <span aria-hidden="true">{initials(name)}</span>
    </div>
  )
}
