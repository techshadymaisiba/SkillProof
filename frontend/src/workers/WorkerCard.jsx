import { Link } from 'react-router-dom'

import RatingSummary from '../reviews/RatingSummary.jsx'
import Avatar from './Avatar.jsx'
import AvailabilityBadge from './AvailabilityBadge.jsx'
import { formatExperience } from './profileForm.js'

/** One worker in the public directory. Only what the directory API exposes is shown. */
export default function WorkerCard({ worker }) {
  return (
    <li className="sp-worker-card">
      <Avatar photo={worker.profile_photo} name={worker.professional_name} size="md" />
      <div className="sp-worker-card-body">
        <h2 className="sp-worker-card-name">
          <Link to={`/workers/${worker.id}`}>{worker.professional_name}</Link>
        </h2>
        {worker.headline && <p className="sp-worker-card-headline">{worker.headline}</p>}
        <p className="sp-job-meta">
          {worker.location && <><i className="bi bi-geo-alt" aria-hidden="true"></i> {worker.location} · </>}
          {formatExperience(worker.years_of_experience)} of experience
        </p>
        <p className="mb-2"><RatingSummary average={worker.rating_average} count={worker.rating_count} /></p>
        <p className="mb-2"><AvailabilityBadge status={worker.availability_status} label={worker.availability_label} /></p>
        {worker.skills.length > 0 && (
          <ul className="sp-chip-list list-unstyled" aria-label="Skills">
            {worker.skills.map((name) => <li key={name} className="sp-chip">{name}</li>)}
          </ul>
        )}
      </div>
    </li>
  )
}
