// Mirrors backend/workers/models.py (WorkerSkill.Proficiency) and its limits.
// These describe what the worker says about themselves; nothing here is verified.

export const PROFICIENCY_OPTIONS = Object.freeze([
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'expert', label: 'Expert' },
])

export const EXPERIENCE_MAX = 60
