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
 *  - workers additionally get My Profile, My Portfolio and their request pages
 *  - customers additionally get My Requests and Create Request
 *  - administrators additionally get the Django Admin
 * `roles` limits a link to those roles; omit it for everyone.
 */
export function getNavLinks(user) {
  const links = [
    { label: 'Home', to: '/' },
    { label: 'Find workers', to: '/workers', end: false },
    { label: 'How it works', to: '/#how-it-works' },
  ]
  if (!user) return links

  links.push({ label: 'My Profile', to: '/profile', roles: [ROLES.WORKER] })
  links.push({ label: 'My Portfolio', to: '/profile/portfolio', roles: [ROLES.WORKER], end: false })
  links.push({ label: 'Available Requests', to: '/work/available', roles: [ROLES.WORKER] })
  links.push({ label: 'Requests Sent to Me', to: '/work/sent', roles: [ROLES.WORKER] })
  links.push({ label: 'My Responses', to: '/work/responses', roles: [ROLES.WORKER] })
  links.push({ label: 'My Requests', to: '/requests', roles: [ROLES.CUSTOMER], end: false })
  links.push({ label: 'Create Request', to: '/requests/new', roles: [ROLES.CUSTOMER] })
  links.push({ label: 'Account', to: '/account' })
  links.push({ label: 'Django Admin', href: getAdminUrl(), roles: [ROLES.ADMIN] })
  return links.filter((link) => !link.roles || link.roles.includes(user.role))
}
