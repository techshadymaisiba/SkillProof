import { useEffect, useState } from 'react'

import api from '../api/client.js'

function StatusRow({ state, label, detail }) {
  const icon = {
    ok: 'bi-check-circle-fill',
    pending: 'bi-three-dots',
    error: 'bi-x-circle-fill',
  }[state]

  return (
    <li className={`sp-status-row sp-status-${state} d-flex align-items-start gap-3`}>
      <i className={`bi ${icon} sp-status-icon`} aria-hidden="true"></i>
      <div>
        <div className="fw-semibold">{label}</div>
        <div className="sp-status-detail">{detail}</div>
      </div>
    </li>
  )
}

export default function Landing() {
  const [backend, setBackend] = useState('pending')

  useEffect(() => {
    let cancelled = false
    api
      .get('/health/')
      .then(() => !cancelled && setBackend('ok'))
      .catch(() => !cancelled && setBackend('error'))
    return () => {
      cancelled = true
    }
  }, [])

  const backendDetail = {
    pending: 'Checking the Django server…',
    ok: 'Django answered on /api/health/.',
    error: 'No answer. Start Django with: python manage.py runserver',
  }[backend]

  return (
    <div className="sp-page">
      <div className="sp-ruler" aria-hidden="true"></div>

      <main className="container sp-main">
        <div className="row">
          <div className="col-12 col-md-10 col-lg-7">
            <h1 className="sp-wordmark">SkillProof</h1>
            <p className="sp-tagline">Proof of skill beyond the certificate.</p>

            <section className="sp-status" aria-label="Foundation status">
              <h2 className="sp-status-title">Foundation status</h2>
              <ul className="list-unstyled mb-0">
                <StatusRow
                  state="ok"
                  label="Frontend running"
                  detail="React, Bootstrap 5 and Bootstrap Icons are loaded."
                />
                <StatusRow
                  state={backend}
                  label={backend === 'error' ? 'Backend not reachable' : 'Backend connected'}
                  detail={backendDetail}
                />
              </ul>
            </section>

            <p className="sp-note">Initial development stage. Nothing to use yet.</p>
          </div>
        </div>
      </main>
    </div>
  )
}
