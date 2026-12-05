import { beforeEach, describe, expect, it, vi } from 'vitest'

const { dbState } = vi.hoisted(() => ({
  dbState: { client: null as { from: ReturnType<typeof vi.fn> } | null },
}))

vi.mock('server-only', () => ({}))

vi.mock('@/lib/supabaseAdmin', () => ({
  get supabaseAdmin() {
    return dbState.client
  },
}))

import { insertVisitorChatQuery } from './visitorChatQueryLog'

describe('insertVisitorChatQuery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    dbState.client = null
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('returns without throwing when the service-role client is missing', async () => {
    await expect(
      insertVisitorChatQuery({
        query: 'Who mentors students?',
        threadMessageCount: 2,
      }),
    ).resolves.toBeUndefined()
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('supabaseAdmin unavailable'),
    )
  })

  it('records the question and does not throw when the insert is denied', async () => {
    const insert = vi.fn().mockResolvedValue({
      error: { message: 'insert denied', code: '42501' },
    })
    dbState.client = { from: vi.fn().mockReturnValue({ insert }) }

    await expect(
      insertVisitorChatQuery({
        query: 'Tell me about batches',
        threadMessageCount: 4,
      }),
    ).resolves.toBeUndefined()

    expect(insert).toHaveBeenCalledWith({
      query_text: 'Tell me about batches',
      thread_message_count: 4,
    })
    expect(console.error).toHaveBeenCalledWith(
      '[visitor-chat] failed to insert visitor_chat_queries row:',
      expect.objectContaining({ message: 'insert denied' }),
    )
  })
})
