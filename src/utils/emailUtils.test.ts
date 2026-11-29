import { describe, expect, it } from 'vitest'

import { parseEmails } from '@/utils/emailUtils'

describe('parseEmails', () => {
  it('splits on commas, semicolons, tabs, and newlines, then lowercases and dedupes', () => {
    const parsed = parseEmails(
      '  Ada@Example.COM, bob@example.com;ada@example.com\tZoe@Example.com\n',
    )

    expect(parsed).toEqual([
      'ada@example.com',
      'bob@example.com',
      'zoe@example.com',
    ])
  })

  it('drops blank tokens and addresses that are not safe to invite', () => {
    expect(
      parseEmails(' , ;\nnot-an-email\nuser@localhost a@b.co\nmentor@bridge.in'),
    ).toEqual(['mentor@bridge.in'])
    expect(parseEmails('   \n\t  ')).toEqual([])
  })

  it('keeps a trimmed address and rejects one with no domain separator', () => {
    expect(parseEmails('  Mentor@Bridge.in  ')).toEqual(['mentor@bridge.in'])
    expect(parseEmails('mentor@bridge')).toEqual([])
    expect(parseEmails('@bridge.in')).toEqual([])
  })
})
