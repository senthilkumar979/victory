import { describe, expect, it } from 'vitest'

import { hallOfFameFormSchema } from './hallOfFameFormSchema'

function parse(overrides: Record<string, unknown> = {}) {
  return hallOfFameFormSchema.safeParse({
    studentEmail: 'ada@example.com',
    dateOfInduction: '2026-04-02',
    ...overrides,
  })
}

function messages(result: ReturnType<typeof parse>): string[] {
  if (result.success) return []
  return result.error.issues.map((issue) => issue.message)
}

describe('hallOfFameFormSchema', () => {
  it('trims a valid email and induction date', () => {
    const result = parse({
      studentEmail: '  Ada@Example.com  ',
      dateOfInduction: '  2026-04-02  ',
    })

    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data).toEqual({
      studentEmail: 'Ada@Example.com',
      dateOfInduction: '2026-04-02',
    })
  })

  it('rejects a blank email, a malformed email, and a date that does not parse', () => {
    expect(messages(parse({ studentEmail: '   ' }))).toContain('Student email is required')
    expect(messages(parse({ studentEmail: '  ada@  ' }))).toContain('Invalid email')
    expect(messages(parse({ dateOfInduction: 'not-a-date' }))).toContain('Invalid date')
    expect(messages(parse({ dateOfInduction: '   ' }))).toContain(
      'Date of induction is required',
    )
  })
})
