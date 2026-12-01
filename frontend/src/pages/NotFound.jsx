import { EmptyState } from '../components/ui/Feedback.jsx'

export default function NotFound() {
  return (
    <div className="container sp-narrow py-5">
      <EmptyState icon="bi-signpost-split" title="We can't find that page" actionTo="/" actionLabel="Back to the home page">
        The link may be out of date, or the page may have moved.
      </EmptyState>
    </div>
  )
}
