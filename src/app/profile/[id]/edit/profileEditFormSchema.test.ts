import { describe, expect, it } from 'vitest'

import { profileEditFormSchema } from './profileEditFormSchema'

const cohortId = '11111111-1111-4111-8111-111111111111'

function parse(overrides: Record<string, unknown> = {}) {
  return profileEditFormSchema.safeParse({
    name: 'Ada Lovelace',
    role: 'Engineer',
    email: 'ada@example.com',
    cohortId,
    ...overrides,
  })
}

function messages(result: ReturnType<typeof parse>): string[] {
  if (result.success) return []
  return result.error.issues.map((issue) => issue.message)
}

describe('profileEditFormSchema', () => {
  it('trims identity fields and stores shorthand gender as M or F', () => {
    const result = parse({
      name: '  Ada Lovelace  ',
      role: '  Engineer  ',
      email: '  Ada@Example.com  ',
      gender: ' f ',
      company: '   ',
      skillSets: '  React, SQL  ',
      fatherGuardianDetails: '  parent note  ',
      motherDetails: '   ',
      experience: [
        {
          company: '  Acme  ',
          role: '  Dev  ',
          summary: '  Built tools  ',
          website: '   ',
        },
      ],
    })

    expect(result.success).toBe(true)
    if (!result.success) return

    expect(result.data).toMatchObject({
      name: 'Ada Lovelace',
      role: 'Engineer',
      email: 'Ada@Example.com',
      gender: 'F',
      company: '',
      skillSets: 'React, SQL',
      fatherGuardianDetails: 'parent note',
      motherDetails: '',
      experience: [
        {
          company: 'Acme',
          role: 'Dev',
          summary: 'Built tools',
          website: '',
        },
      ],
    })
    expect(result.data.mentorBridgeExp).toBeUndefined()
  })

  it('accepts m and a blank gender, and rejects other values', () => {
    const male = parse({ gender: 'm' })
    const blank = parse({ gender: '   ' })
    const word = parse({ gender: 'male' })

    expect(male.success).toBe(true)
    if (male.success) expect(male.data.gender).toBe('M')
    expect(blank.success).toBe(true)
    if (blank.success) expect(blank.data.gender).toBe('')
    expect(messages(word)).toContain(
      'Choose Male, Female, or leave gender blank',
    )
  })

  it('rejects a whitespace name, a non-uuid cohort, and a malformed email', () => {
    expect(messages(parse({ name: '   ' }))).toContain('Full name is required')
    expect(messages(parse({ role: '   ' }))).toContain(
      'Please select your role or title',
    )
    expect(messages(parse({ cohortId: 'cohort-9' }))).toContain(
      'Select a cohort',
    )
    expect(messages(parse({ email: '  ada@  ' }))).toContain(
      'Enter a valid email address',
    )
  })
})
