import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'

import { ROLE_ICONS, roleLabel } from '../auth/roles.js'
import { useAuth } from '../auth/useAuth.js'
import { getNavLinks } from './navigation.js'

function Brand() {
  return (
    <Link to="/" className="navbar-brand sp-brand">
      <span className="sp-brand-mark" aria-hidden="true"></span>
      <span>
        Skill<em>Proof</em>
      </span>
    </Link>
  )
}

export default function Navbar() {
  const { user, isAuthenticated, isLoading, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  // The mobile menu is "open" only for the location it was opened on, so it
  // closes by itself after any navigation.
  const [openedAt, setOpenedAt] = useState(null)
  const open = openedAt === location.key

  const links = getNavLinks(isAuthenticated ? user : null)

  function handleLogout() {
    logout()
    navigate('/login')
  }

  return (
    <header className="sp-header">
      <nav className="navbar navbar-expand-lg" aria-label="Main">
        <div className="container">
          <Brand />
          <button
            type="button"
            className="navbar-toggler"
            aria-controls="main-menu"
            aria-expanded={open}
            aria-label="Toggle navigation"
            onClick={() => setOpenedAt(open ? null : location.key)}
          >
            <span className="navbar-toggler-icon"></span>
          </button>

          <div id="main-menu" className={`collapse navbar-collapse${open ? ' show' : ''}`}>
            <ul className="navbar-nav me-auto mb-2 mb-lg-0">
              {links.map((link) => (
                <li className="nav-item" key={link.label}>
                  {link.href ? (
                    <a className="nav-link" href={link.href}>
                      {link.label} <i className="bi bi-box-arrow-up-right small" aria-hidden="true"></i>
                    </a>
                  ) : link.to.includes('#') ? (
                    // Section links point inside a page, so they are never "the current page".
                    <Link className="nav-link" to={link.to}>
                      {link.label}
                    </Link>
                  ) : (
                    <NavLink className="nav-link" to={link.to} end={link.end !== false}>
                      {link.label}
                    </NavLink>
                  )}
                </li>
              ))}
            </ul>

            {!isLoading && (
              <div className="d-flex flex-column flex-lg-row align-items-lg-center gap-2 gap-lg-3 pb-3 pb-lg-0">
                {isAuthenticated ? (
                  <>
                    <span className="sp-userchip" aria-label={`Signed in as ${user.username}, ${roleLabel(user.role)}`}>
                      <i className={`bi ${ROLE_ICONS[user.role]}`} aria-hidden="true"></i>
                      <span className="sp-userchip-name">{user.username}</span>
                      <span className="sp-role-badge">{roleLabel(user.role)}</span>
                    </span>
                    <button type="button" className="btn btn-outline-primary" onClick={handleLogout}>
                      Log out
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="nav-link px-lg-2">
                      Log in
                    </Link>
                    <Link to="/register" className="btn btn-primary">
                      Join SkillProof
                    </Link>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </nav>
    </header>
  )
}
