import { AVAILABILITY } from './constants.js'

// A different shape for each state, plus the text, so colour is never the only signal.
const ICONS = {
  [AVAILABILITY.AVAILABLE]: 'bi-circle-fill',
  [AVAILABILITY.BUSY]: 'bi-circle-half',
  [AVAILABILITY.UNAVAILABLE]: 'bi-circle',
}

export default function AvailabilityBadge({ status, label }) {
  return (
    <span className={`sp-avail sp-avail-${status}`}>
      <i className={`bi ${ICONS[status] ?? 'bi-circle'}`} aria-hidden="true"></i>
      {label}
    </span>
  )
}
