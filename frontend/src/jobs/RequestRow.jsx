import { Link } from 'react-router-dom'

import { budgetText, formatDate } from './jobUtils.js'
import StatusBadge from './StatusBadge.jsx'

/** One request in a list. `extra` is role-specific text (e.g. number of responses). */
export default function RequestRow({ job, extra }) {
  return (
    <li className="sp-job-row">
      <div className="sp-job-row-main">
        <h2 className="sp-job-title">
          <Link to={`/requests/${job.id}`}>{job.title}</Link>
        </h2>
        <p className="sp-job-meta">
          {job.skill.name} · {job.skill.category}
          {job.location && ` · ${job.location}`}
          {job.preferred_date && ` · Wanted by ${formatDate(job.preferred_date)}`}
        </p>
        <p className="sp-job-meta">
          {job.type_label} request · Budget: {budgetText(job.budget_min, job.budget_max)}
          {job.assigned_worker && job.request_type === 'direct' && ` · Sent to ${job.assigned_worker.professional_name}`}
        </p>
      </div>
      <div className="sp-job-row-side">
        <StatusBadge status={job.status} label={job.status_label} />
        {extra && <span className="sp-job-extra">{extra}</span>}
      </div>
    </li>
  )
}
