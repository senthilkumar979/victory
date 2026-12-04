import { describe, expect, it } from 'vitest'

import { partnerFormSchema } from './partnerFormSchema'

function parse(overrides: Record<string, unknown> = {}) {
  return partnerFormSchema.safeParse({
    name: 'Ada',
    company: 'Acme',
    location: 'Chennai',
    ...overrides,
  })
}

function messages(result: ReturnType<typeof parse>): string[] {
  if (result.success) return []
  return result.error.issues.map((issue) => issue.message)
}

describe('partnerFormSchema', () => {
  it('trims identity fields and accepts an email without a phone', () => {
    const result = parse({
      name: '  Ada  ',
      company: '  Acme  ',
      location: '  Chennai  ',
      primaryEmail: '  Ada@Example.com  ',
      primaryContact: '   ',
    })

    expect(result.success).toBe(true)
    if (!result.success) return

    expect(result.data).toMatchObject({
      name: 'Ada',
      company: 'Acme',
      location: 'Chennai',
      primaryEmail: 'Ada@Example.com',
      primaryContact: '',
    })
  })

  it('accepts a phone when the email is blank', () => {
    const result = parse({ primaryContact: '  +91 99999  ' })

    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data.primaryContact).toBe('+91 99999')
  })

  it('requires a name and at least one primary contact channel', () => {
    expect(messages(parse({ name: '   ', primaryEmail: 'ada@example.com' }))).toContain(
      'Name is required',
    )
    expect(
      messages(parse({ primaryEmail: '   ', primaryContact: '\n' })),
    ).toContain('Either primary email or primary contact is required')
    expect(messages(parse({ company: '  ', primaryEmail: 'ada@example.com' }))).toContain(
      'Company is required',
    )
    expect(messages(parse({ location: '  ', primaryEmail: 'ada@example.com' }))).toContain(
      'Location is required',
    )
  })
})
