import { describe, expect, it } from 'vitest'

import { awardFormSchema } from './awardFormSchema'

function parse(overrides: Record<string, unknown> = {}) {
  return awardFormSchema.safeParse({
    awardedTo: 'ada@example.com',
    awardedOn: '2026-04-02',
    description: 'Won the lab',
    ...overrides,
  })
}

function messages(result: ReturnType<typeof parse>): string[] {
  if (result.success) return []
  return result.error.issues.map((issue) => issue.message)
}

describe('awardFormSchema', () => {
  it('trims the recipient and description and keeps a blank category', () => {
    const result = parse({
      awardedTo: '  ada@example.com  ',
      awardedToName: '  Ada  ',
      awardedOn: '  2026-04-02  ',
      description: '  Won the lab  ',
      awardCategoryId: '   ',
    })

    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data).toMatchObject({
      awardedTo: 'ada@example.com',
      awardedToName: 'Ada',
      awardedOn: '2026-04-02',
      description: 'Won the lab',
      awardCategoryId: '',
    })
  })

  it('rejects a blank recipient, a blank description, and a date that does not parse', () => {
    expect(messages(parse({ awardedTo: '   ' }))).toContain('Recipient email is required')
    expect(messages(parse({ description: '   ' }))).toContain('Description is required')
    expect(messages(parse({ awardedOn: 'not-a-date' }))).toContain('Invalid date')
    expect(messages(parse({ awardedOn: '   ' }))).toContain('Award date is required')
  })
})
