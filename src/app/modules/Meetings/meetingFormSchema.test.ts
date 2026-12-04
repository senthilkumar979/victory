import { describe, expect, it } from 'vitest'

import { meetingFormSchema } from './meetingFormSchema'

function parse(overrides: Record<string, unknown> = {}) {
  return meetingFormSchema.safeParse({
    title: 'Standup',
    googleGroupId: 'group-1',
    date: '2026-04-02T09:30:00.000Z',
    description: 'Weekly plan',
    ...overrides,
  })
}

function messages(result: ReturnType<typeof parse>): string[] {
  if (result.success) return []
  return result.error.issues.map((issue) => issue.message)
}

describe('meetingFormSchema', () => {
  it('trims required fields and keeps optional links blank', () => {
    const result = parse({
      title: '  Standup  ',
      googleGroupId: '  group-1  ',
      date: '  2026-04-02T09:30:00.000Z  ',
      description: '  Weekly plan  ',
      meetingLink: '   ',
      coverImageUrl: '   ',
    })

    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data).toMatchObject({
      title: 'Standup',
      googleGroupId: 'group-1',
      date: '2026-04-02T09:30:00.000Z',
      description: 'Weekly plan',
      meetingLink: '',
      coverImageUrl: '',
    })
  })

  it('rejects a blank title, group, description, and a date that does not parse', () => {
    expect(messages(parse({ title: '   ' }))).toContain('Title is required')
    expect(messages(parse({ googleGroupId: '   ' }))).toContain('Google Group is required')
    expect(messages(parse({ description: '   ' }))).toContain('Description is required')
    expect(messages(parse({ date: 'not-a-date' }))).toContain(
      'Date and time must be valid',
    )
    expect(messages(parse({ date: '   ' }))).toContain('Date and time are required')
  })
})
