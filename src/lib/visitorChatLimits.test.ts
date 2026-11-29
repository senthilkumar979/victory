import { describe, expect, it } from 'vitest'

import {
  clampMessageContents,
  trimMessagesForVisitorChatApi,
  VISITOR_CHAT_MAX_MESSAGE_CHARS,
  VISITOR_CHAT_MAX_MESSAGES,
} from '@/lib/visitorChatLimits'

interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
  id?: string
}

function turn(role: ChatTurn['role'], content: string): ChatTurn {
  return { role, content }
}

describe('trimMessagesForVisitorChatApi', () => {
  it('returns the same array when the thread is within the request cap', () => {
    const messages = [turn('assistant', 'welcome'), turn('user', 'hi')]

    expect(trimMessagesForVisitorChatApi(messages)).toBe(messages)
    expect(
      trimMessagesForVisitorChatApi(
        Array.from({ length: VISITOR_CHAT_MAX_MESSAGES }, (_, index) =>
          turn(index % 2 === 0 ? 'user' : 'assistant', String(index)),
        ),
      ),
    ).toHaveLength(VISITOR_CHAT_MAX_MESSAGES)
  })

  it('keeps the newest turns and drops a leading assistant prefix', () => {
    const older = Array.from({ length: 10 }, (_, index) =>
      turn('user', `old-${index}`),
    )
    const tail = [
      turn('assistant', 'welcome'),
      turn('assistant', 'still leading'),
      ...Array.from({ length: VISITOR_CHAT_MAX_MESSAGES - 2 }, (_, index) =>
        turn(index % 2 === 0 ? 'user' : 'assistant', `kept-${index}`),
      ),
    ]

    const result = trimMessagesForVisitorChatApi([...older, ...tail])

    expect(result).toHaveLength(VISITOR_CHAT_MAX_MESSAGES - 2)
    expect(result[0]).toEqual({ role: 'user', content: 'kept-0' })
    expect(result.at(-1)).toEqual(tail.at(-1))
  })

  it('does not drop a user turn that begins the retained window', () => {
    const messages = Array.from(
      { length: VISITOR_CHAT_MAX_MESSAGES + 1 },
      (_, index) => turn(index % 2 === 1 ? 'user' : 'assistant', String(index)),
    )

    const result = trimMessagesForVisitorChatApi(messages)

    expect(result).toHaveLength(VISITOR_CHAT_MAX_MESSAGES)
    expect(result[0]).toEqual({ role: 'user', content: '1' })
  })

  it('returns an empty thread when the retained window is only assistant turns', () => {
    const messages = Array.from(
      { length: VISITOR_CHAT_MAX_MESSAGES + 3 },
      () => turn('assistant', 'only'),
    )

    expect(trimMessagesForVisitorChatApi(messages)).toEqual([])
  })
})

describe('clampMessageContents', () => {
  it('leaves a message at the character cap unchanged and slices one past it', () => {
    const exact = 'a'.repeat(VISITOR_CHAT_MAX_MESSAGE_CHARS)
    const over = 'b'.repeat(VISITOR_CHAT_MAX_MESSAGE_CHARS + 1)
    const input: ChatTurn[] = [
      { role: 'user', content: exact, id: 'keep' },
      { role: 'assistant', content: over, id: 'trim' },
    ]

    const result = clampMessageContents(input)

    expect(result[0]).toBe(input[0])
    expect(result[1]).toEqual({
      role: 'assistant',
      content: 'b'.repeat(VISITOR_CHAT_MAX_MESSAGE_CHARS),
      id: 'trim',
    })
    expect(input[1]?.content).toHaveLength(VISITOR_CHAT_MAX_MESSAGE_CHARS + 1)
  })
})
