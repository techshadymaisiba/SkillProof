export default function StatusBadge({ status, label }) {
  return <span className={`sp-status sp-status-${status}`}>{label ?? status}</span>
}
