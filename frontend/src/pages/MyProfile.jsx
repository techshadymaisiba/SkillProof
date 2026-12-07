import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { createMyProfile, getMyProfile, updateMyProfile } from '../api/workers.js'
import { parseApiError } from '../api/errors.js'
import { useResource } from '../api/useResource.js'
import { roleLabel } from '../auth/roles.js'
import { useAuth } from '../auth/useAuth.js'
import { ErrorAlert, Loading, SuccessNotice } from '../components/ui/Feedback.jsx'
import SkillsSection from '../skills/SkillsSection.jsx'
import ProfileForm from '../workers/ProfileForm.jsx'

function AccountPanel() {
  const { user } = useAuth()
  return (
    <section className="sp-side-panel" aria-labelledby="account-panel-title">
      <h2 id="account-panel-title" className="sp-side-title">Your account</h2>
      <p className="sp-side-text">
        Your sign-in details are managed separately. Changing your professional profile never changes
        your password or how you log in.
      </p>
      <dl className="sp-mini-dl">
        <div><dt>Username</dt><dd>{user.username}</dd></div>
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        <div><dt>Account type</dt><dd>{roleLabel(user.role)}</dd></div>
      </dl>
      <Link to="/account">Go to your account</Link>
    </section>
  )
}

function ProfileEditor({ profile, onSaved }) {
  const [saved, setSaved] = useState(null)
  const noticeRef = useRef(null)
  const isNew = !profile

  async function save(payload) {
    const result = isNew ? await createMyProfile(payload) : await updateMyProfile(payload)
    setSaved(
      isNew
        ? 'Your profile is created. Customers can now see it.'
        : 'Your changes are saved.',
    )
    onSaved(result)
    // Move attention to the confirmation so screen reader users hear it.
    requestAnimationFrame(() => noticeRef.current?.focus())
  }

  return (
    <div className="container sp-editor">
      <div className="row gy-5">
        <div className="col-lg-8">
          <p className="sp-eyebrow">Professional profile</p>
          <h1 className="sp-auth-title">{isNew ? 'Build your professional profile' : 'My professional profile'}</h1>
          {isNew && (
            <p className="sp-intro">
              Customers decide who to trust based on who you are and what you have done. Your profile is
              where they find your name, your trade, your experience and where you work, and it is the
              foundation the rest of your SkillProof record will be built on.
            </p>
          )}

          <div ref={noticeRef} tabIndex="-1" className="sp-focus-target">
            {saved && <SuccessNotice onDismiss={() => setSaved(null)}>{saved}</SuccessNotice>}
          </div>

          {/* Remount after each save so the form starts from what is now stored. */}
          <ProfileForm key={profile?.updated_at ?? 'new'} profile={profile} onSave={save} />

          {profile ? (
            <SkillsSection />
          ) : (
            <p className="sp-skills-hint">
              <i className="bi bi-tools" aria-hidden="true"></i> Once your profile is created you can add
              your skills and specializations here.
            </p>
          )}
        </div>

        <aside className="col-lg-4">
          <AccountPanel />
          {profile && (
            <section className="sp-side-panel" aria-labelledby="portfolio-panel-title">
              <h2 id="portfolio-panel-title" className="sp-side-title">Your portfolio</h2>
              <p className="sp-side-text">
                Show what you have done. Document completed projects with photographs, and choose which ones
                are public.
              </p>
              <Link to="/profile/portfolio" className="btn btn-outline-primary btn-sm">Open my portfolio</Link>
            </section>
          )}
          {profile && (
            <section className="sp-side-panel" aria-labelledby="public-panel-title">
              <h2 id="public-panel-title" className="sp-side-title">How customers see you</h2>
              <p className="sp-side-text">
                Your public profile shows your photo, name, headline, location, experience, availability
                and bio. Your phone number stays private.
              </p>
              <Link to={`/workers/${profile.id}`} className="btn btn-outline-primary btn-sm">
                View public profile
              </Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}

export default function MyProfile() {
  const { status, data, error, reload, update } = useResource('my-profile', getMyProfile)

  if (status === 'loading') return <Loading fullPage label="Loading your profile…" />

  // 404 only means "no profile yet": show the onboarding form.
  const noProfileYet = status === 'error' && error?.response?.status === 404
  if (status === 'error' && !noProfileYet) {
    return (
      <div className="container sp-narrow py-5">
        <ErrorAlert
          message={parseApiError(error, { fallback: "We couldn't load your profile." }).message}
          onRetry={reload}
        />
      </div>
    )
  }

  return <ProfileEditor profile={noProfileYet ? null : data} onSaved={update} />
}
