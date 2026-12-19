import { Link, useParams } from 'react-router-dom'

import { parseApiError } from '../api/errors.js'
import { getMyProfile, getPublicProfile } from '../api/workers.js'
import { useResource } from '../api/useResource.js'
import { ROLES } from '../auth/roles.js'
import { useAuth } from '../auth/useAuth.js'
import { EmptyState, ErrorAlert, Loading } from '../components/ui/Feedback.jsx'
import Avatar from '../workers/Avatar.jsx'
import AvailabilityBadge from '../workers/AvailabilityBadge.jsx'
import SelectedWork from '../portfolio/SelectedWork.jsx'
import RatingSummary from '../reviews/RatingSummary.jsx'
import ReviewList from '../reviews/ReviewList.jsx'
import SkillsList from '../skills/SkillsList.jsx'
import { formatExperience } from '../workers/profileForm.js'

function Detail({ label, children }) {
  return (
    <div className="sp-dl-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export default function PublicProfile() {
  const { id } = useParams()
  const { user } = useAuth()
  const { status, data: profile, error, reload } = useResource(`public-${id}`, () => getPublicProfile(id))

  // A worker looking at their own public page also gets a way back to editing.
  const isWorker = user?.role === ROLES.WORKER
  const own = useResource(`own-${user?.id ?? 'none'}`, () =>
    isWorker ? getMyProfile().catch(() => null) : Promise.resolve(null),
  )
  const isOwner = Boolean(profile && own.data && own.data.id === profile.id)

  if (status === 'loading') return <Loading fullPage label="Loading profile…" />

  if (status === 'error') {
    if (error?.response?.status === 404) {
      return (
        <div className="container sp-narrow py-5">
          <EmptyState icon="bi-person-x" title="This profile isn't available" actionTo="/" actionLabel="Back to the home page">
            It may have been removed, or the link may be wrong.
          </EmptyState>
        </div>
      )
    }
    return (
      <div className="container sp-narrow py-5">
        <ErrorAlert
          message={parseApiError(error, { fallback: "We couldn't load this profile." }).message}
          onRetry={reload}
        />
      </div>
    )
  }

  return (
    <article className="container sp-profile">
      {isOwner && (
        <div className="sp-owner-bar">
          <span>This is how customers see your profile.</span>
          <Link to="/profile" className="btn btn-primary btn-sm">Edit profile</Link>
        </div>
      )}

      {user?.role === ROLES.CUSTOMER && (
        <div className="sp-owner-bar">
          <span>Need this worker's skills? Send them a request directly.</span>
          <Link to={`/requests/new?worker=${profile.id}`} className="btn btn-primary btn-sm">Request this worker</Link>
        </div>
      )}

      <header className="sp-profile-head">
        <Avatar photo={profile.profile_photo} name={profile.professional_name} />
        <div className="sp-profile-id">
          <p className="sp-eyebrow">Worker profile</p>
          <h1 className="sp-profile-name">{profile.professional_name}</h1>
          {profile.headline && <p className="sp-profile-headline">{profile.headline}</p>}
          <ul className="sp-profile-meta list-unstyled">
            {profile.location && (
              <li><i className="bi bi-geo-alt" aria-hidden="true"></i> {profile.location}</li>
            )}
            <li><i className="bi bi-briefcase" aria-hidden="true"></i> {formatExperience(profile.years_of_experience)} of experience</li>
            <li><AvailabilityBadge status={profile.availability_status} label={profile.availability_label} /></li>
          </ul>
          <p className="mb-0"><RatingSummary average={profile.rating_average} count={profile.rating_count} /></p>
        </div>
      </header>

      <div className="row gy-5 sp-profile-body">
        <section className="col-lg-8" aria-labelledby="about-title">
          <h2 id="about-title" className="sp-section-title">About</h2>
          {profile.bio ? (
            <p className="sp-bio">{profile.bio}</p>
          ) : (
            <p className="sp-empty-text">This worker hasn't written about their work yet.</p>
          )}

          <SkillsList groups={profile.skills ?? []} />
          <SelectedWork workerId={profile.id} />

          <section aria-labelledby="reviews-title" className="mt-5">
            <h2 id="reviews-title" className="sp-section-title">Customer reviews</h2>
            <p className="sp-job-meta">Written only by customers whose completed jobs this worker did through SkillProof.</p>
            <ReviewList workerId={profile.id} />
          </section>
        </section>

        <aside className="col-lg-4" aria-labelledby="details-title">
          <h2 id="details-title" className="sp-section-title">Professional details</h2>
          <dl className="sp-dl sp-dl-tight">
            <Detail label="Experience">{formatExperience(profile.years_of_experience)}</Detail>
            <Detail label="Location">{profile.location || <span className="sp-empty-text">Not shared</span>}</Detail>
            <Detail label="Availability">
              <AvailabilityBadge status={profile.availability_status} label={profile.availability_label} />
            </Detail>
          </dl>
        </aside>
      </div>
    </article>
  )
}
