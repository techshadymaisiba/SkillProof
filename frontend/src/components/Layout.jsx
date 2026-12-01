import { Outlet } from 'react-router-dom'

import Footer from './Footer.jsx'
import Navbar from './Navbar.jsx'

export default function Layout() {
  return (
    <div className="sp-shell">
      <a href="#main" className="sp-skip">
        Skip to main content
      </a>
      <Navbar />
      <main id="main" tabIndex="-1" className="sp-main">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
