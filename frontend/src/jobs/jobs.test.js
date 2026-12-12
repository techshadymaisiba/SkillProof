import { describe, expect, it } from 'vitest'

import { getNavLinks } from '../components/navigation.js'
import { budgetText, requestPayload, validateRequest, validateResponse } from './jobUtils.js'

const valid = {
  title: 'Fix wiring',
  description: 'Sockets trip the breaker.',
  skill: '3',
  location: 'Nairobi',
  preferred_date: '',
  budget_min: '',
  budget_max: '',
}

describe('request validation', () => {
  it('accepts a request with no date and no budget', () => {
    expect(validateRequest(valid)).toEqual({})
  })

  it('asks for the required fields', () => {
    const errors = validateRequest({ ...valid, title: ' ', description: '', location: '', skill: '' })
    expect(Object.keys(errors).sort()).toEqual(['description', 'location', 'skill', 'title'])
  })

  it('rejects a past date and an inverted budget', () => {
    expect(validateRequest({ ...valid, preferred_date: '2000-01-01' }).preferred_date).toBeTruthy()
    expect(validateRequest({ ...valid, budget_min: '900', budget_max: '100' }).budget_max).toBeTruthy()
  })

  it('does not require the skill when editing', () => {
    expect(validateRequest({ ...valid, skill: '' }, { isNew: false })).toEqual({})
  })

  it('leaves optional fields out of the payload', () => {
    expect(requestPayload(valid)).toEqual({ title: 'Fix wiring', description: 'Sockets trip the breaker.', location: 'Nairobi' })
  })
})

describe('response validation', () => {
  it('needs a message only', () => {
    expect(validateResponse({ message: 'I can help', proposed_price: '', estimated_completion_days: '' })).toEqual({})
    expect(validateResponse({ message: ' ', proposed_price: '', estimated_completion_days: '' }).message).toBeTruthy()
  })

  it('checks price and days when given', () => {
    const errors = validateResponse({ message: 'ok', proposed_price: '-5', estimated_completion_days: '0' })
    expect(Object.keys(errors).sort()).toEqual(['estimated_completion_days', 'proposed_price'])
  })
})

describe('budget text', () => {
  it('describes an optional budget', () => {
    expect(budgetText(null, null)).toBe('Not stated')
    expect(budgetText('100', null)).toMatch(/^From/)
    expect(budgetText(null, '100')).toMatch(/^Up to/)
  })
})

describe('navigation by role', () => {
  const labels = (role) => getNavLinks({ role }).map((l) => l.label)

  it('shows customers only the customer request links', () => {
    const links = labels('customer')
    expect(links).toEqual(expect.arrayContaining(['My Requests', 'Create Request']))
    expect(links).not.toContain('Available Requests')
  })

  it('shows workers only the worker request links', () => {
    const links = labels('worker')
    expect(links).toEqual(expect.arrayContaining(['Available Requests', 'Requests Sent to Me', 'My Responses']))
    expect(links).not.toContain('Create Request')
  })
})
