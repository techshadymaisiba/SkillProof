import { ROLES } from '../auth/roles.js'

// Where the Django Admin lives: the same host as the API, under /admin/.
export function getAdminUrl() {
  const base = import.meta.env.VITE_API_BASE_URL || '/api'
  try {
    return `${new URL(base, window.location.origin).origin}/admin/`
  } catch {
    return '/admin/'
  }
}

/**
 * Links shown in the navigation bar.
 *  - visitors: public links
 *  - signed-in users: the same plus their account
 *  - workers additionally get My Profile and My Portfolio
 *  - administrators additionally get the Django Admin
 * `roles` limits a link to those roles; omit it for everyone.
 */
export function getNavLinks(user) {
  const links = [
    { label: 'Home', to: '/' },
    { label: 'How it works', to: '/#how-it-works' },
  ]
  if (!user) return links

  links.push({ label: 'My Profile', to: '/profile', roles: [ROLES.WORKER] })
  links.push({ label: 'My Portfolio', to: '/profile/portfolio', roles: [ROLES.WORKER], end: false })
  links.push({ label: 'Account', to: '/account' })
  links.push({ label: 'Django Admin', href: getAdminUrl(), roles: [ROLES.ADMIN] })
  return links.filter((link) => !link.roles || link.roles.includes(user.role))
}
