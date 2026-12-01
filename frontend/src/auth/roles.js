// Role values mirror backend/accounts/choices.py (Role). Keep them in sync.
export const ROLES = Object.freeze({
  WORKER: 'worker',
  CUSTOMER: 'customer',
  ADMIN: 'admin',
})

export const ROLE_LABELS = Object.freeze({
  [ROLES.WORKER]: 'Worker',
  [ROLES.CUSTOMER]: 'Customer',
  [ROLES.ADMIN]: 'Administrator',
})

export const ROLE_ICONS = Object.freeze({
  [ROLES.WORKER]: 'bi-tools',
  [ROLES.CUSTOMER]: 'bi-person',
  [ROLES.ADMIN]: 'bi-shield-check',
})

// Roles a visitor may pick when registering. Administrators are never
// self-registered (the backend rejects it as well).
export const SELF_REGISTRATION_ROLES = Object.freeze([ROLES.WORKER, ROLES.CUSTOMER])

export const roleLabel = (role) => ROLE_LABELS[role] ?? role
