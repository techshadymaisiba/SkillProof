import { Link } from 'react-router-dom'

export default function Footer() {
  return (
    <footer className="sp-footer">
      <div className="container">
        <div className="row gy-4">
          <div className="col-lg-6">
            <p className="sp-footer-brand">
              Skill<em>Proof</em>
            </p>
            <p className="sp-footer-tagline">Proof of skill beyond the certificate.</p>
          </div>
          <div className="col-6 col-lg-3">
            <h2 className="sp-footer-heading">Explore</h2>
            <ul className="list-unstyled mb-0">
              <li><Link to="/">Home</Link></li>
              <li><Link to="/#how-it-works">How it works</Link></li>
            </ul>
          </div>
          <div className="col-6 col-lg-3">
            <h2 className="sp-footer-heading">Account</h2>
            <ul className="list-unstyled mb-0">
              <li><Link to="/login">Log in</Link></li>
              <li><Link to="/register">Join SkillProof</Link></li>
            </ul>
          </div>
        </div>
        <p className="sp-footer-note">
          SkillProof is in early development. Examples on this site are illustrative and do not
          describe real people or jobs.
        </p>
      </div>
    </footer>
  )
}
