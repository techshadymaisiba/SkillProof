import { formatExperience } from '../workers/profileForm.js'
import { EXPERIENCE_MAX } from './constants.js'

/** "Advanced · 5 years", or whichever parts the worker filled in. Empty string if neither. */
export function describeSkill({ experience_years: years, proficiency_label: label }) {
  const parts = []
  if (label) parts.push(label)
  if (years !== null && years !== undefined) parts.push(formatExperience(years))
  return parts.join(' · ')
}

/** Sort by category, then skill, the way the API returns them. */
export function sortWorkerSkills(list) {
  return [...list].sort(
    (a, b) =>
      a.category.name.localeCompare(b.category.name) || a.skill.name.localeCompare(b.skill.name),
  )
}

/** [{ category, items: [workerSkill] }] for the worker's own list. */
export function groupWorkerSkills(list) {
  const groups = []
  for (const item of sortWorkerSkills(list)) {
    const last = groups[groups.length - 1]
    if (last && last.category.id === item.category.id) last.items.push(item)
    else groups.push({ category: item.category, items: [item] })
  }
  return groups
}

/** Quick check for the optional experience field. Returns an error message or null. */
export function validateExperience(text) {
  const value = text.trim()
  if (value === '') return null // optional
  if (!/^\d+$/.test(value)) return 'Enter a whole number of years (0 or more), or leave this blank.'
  if (Number(value) > EXPERIENCE_MAX) return `Enter a number from 0 to ${EXPERIENCE_MAX}.`
  return null
}

/** '' -> null (not specified), otherwise a number. */
export const parseExperience = (text) => (text.trim() === '' ? null : Number(text.trim()))
