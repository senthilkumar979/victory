import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { VISITOR_CHAT_MAX_MESSAGE_CHARS } from '@/lib/visitorChatLimits'
import {
  loadVisitorChatMessages,
  saveVisitorChatMessages,
  VISITOR_CHAT_STORAGE_KEY,
} from '@/lib/visitorChatStorage'

describe('visitor chat storage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('returns null for missing, empty, and corrupt payloads', () => {
    expect(loadVisitorChatMessages()).toBeNull()

    localStorage.setItem(VISITOR_CHAT_STORAGE_KEY, '{')
    expect(loadVisitorChatMessages()).toBeNull()

    localStorage.setItem(VISITOR_CHAT_STORAGE_KEY, '[]')
    expect(loadVisitorChatMessages()).toBeNull()

    localStorage.setItem(
      VISITOR_CHAT_STORAGE_KEY,
      JSON.stringify([{ role: 'system', content: 'nope' }, { role: 'user' }]),
    )
    expect(loadVisitorChatMessages()).toBeNull()
  })

  it('keeps valid turns, preserves extra fields, and clamps legacy overflow', () => {
    const overflow = 'x'.repeat(VISITOR_CHAT_MAX_MESSAGE_CHARS + 25)
    localStorage.setItem(
      VISITOR_CHAT_STORAGE_KEY,
      JSON.stringify([
        { role: 'Assistant', content: 'wrong case' },
        { role: 'user', content: '' },
        { role: 'user', content: '   ', id: 'blank-kept' },
        { role: 'assistant', content: overflow, id: 'long' },
      ]),
    )

    expect(loadVisitorChatMessages()).toEqual([
      { role: 'user', content: '   ', id: 'blank-kept' },
      {
        role: 'assistant',
        content: 'x'.repeat(VISITOR_CHAT_MAX_MESSAGE_CHARS),
        id: 'long',
      },
    ])
  })

  it('persists the thread and ignores storage failures', () => {
    const messages = [{ role: 'user' as const, content: 'hello' }]

    saveVisitorChatMessages(messages)

    expect(localStorage.getItem(VISITOR_CHAT_STORAGE_KEY)).toBe(
      JSON.stringify(messages),
    )

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })

    expect(() => saveVisitorChatMessages(messages)).not.toThrow()
  })

  it('does not touch storage when window is unavailable', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem')
    vi.stubGlobal('window', undefined)

    expect(loadVisitorChatMessages()).toBeNull()
    expect(() =>
      saveVisitorChatMessages([{ role: 'user', content: 'hi' }]),
    ).not.toThrow()
    expect(getItem).not.toHaveBeenCalled()
  })
})
