import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { VISITOR_CHAT_GENERIC_ERROR } from '@/lib/visitorChatClientError'
import { VISITOR_CHAT_MAX_MESSAGE_CHARS } from '@/lib/visitorChatLimits'

const { insertMock, contextMock, gemini } = vi.hoisted(() => ({
  insertMock: vi.fn(),
  contextMock: vi.fn(),
  gemini: {
    apiKey: undefined as string | undefined,
    systemInstruction: undefined as string | undefined,
    history: undefined as unknown,
    sent: undefined as string | undefined,
    reply: 'ok',
    sendError: null as unknown,
    constructed: 0,
  },
}))

vi.mock('@/lib/visitorChatQueryLog', () => ({
  insertVisitorChatQuery: insertMock,
}))

vi.mock('@/lib/visitorChatDataContext', () => ({
  getCachedVisitorChatDataContext: contextMock,
}))

vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: function GoogleGenerativeAI(apiKey: string) {
    gemini.apiKey = apiKey
    gemini.constructed += 1
    return {
      getGenerativeModel(args: { systemInstruction?: string }) {
        gemini.systemInstruction = args.systemInstruction
        return {
          startChat({ history }: { history: unknown }) {
            gemini.history = history
            return {
              async sendMessage(text: string) {
                gemini.sent = text
                if (gemini.sendError) throw gemini.sendError
                return { response: { text: () => gemini.reply } }
              },
            }
          },
        }
      },
    }
  },
}))

import { POST } from './route'

const originalApiKey = process.env.GEMINI_API_KEY

function post(body: unknown) {
  return new NextRequest('http://localhost/api/visitor-chat', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  })
}

function userTurn(content: string) {
  return { role: 'user' as const, content }
}

describe('POST /api/visitor-chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.GEMINI_API_KEY = 'unit-test-key'
    gemini.apiKey = undefined
    gemini.systemInstruction = undefined
    gemini.history = undefined
    gemini.sent = undefined
    gemini.reply = 'See ttps://mentorbridge.in'
    gemini.sendError = null
    gemini.constructed = 0
    insertMock.mockResolvedValue(undefined)
    contextMock.mockResolvedValue('Ada | Engineer')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    if (originalApiKey === undefined) {
      delete process.env.GEMINI_API_KEY
      return
    }
    process.env.GEMINI_API_KEY = originalApiKey
  })

  it('does not call the model when the API key is missing or blank', async () => {
    delete process.env.GEMINI_API_KEY
    const missing = await POST(post({ messages: [userTurn('hi')] }))

    process.env.GEMINI_API_KEY = '   '
    const blank = await POST(post({ messages: [userTurn('hi')] }))

    expect(missing.status).toBe(503)
    expect(blank.status).toBe(503)
    await expect(missing.json()).resolves.toEqual({
      error: 'Chat is temporarily unavailable.',
    })
    expect(gemini.constructed).toBe(0)
    expect(insertMock).not.toHaveBeenCalled()
  })

  it('rejects invalid JSON, a non-user ending, and an over-long message before logging', async () => {
    const invalid = await POST(post('{'))
    const endedByAssistant = await POST(
      post({ messages: [{ role: 'assistant', content: 'welcome' }] }),
    )
    const tooLong = await POST(
      post({
        messages: [userTurn('a'.repeat(VISITOR_CHAT_MAX_MESSAGE_CHARS + 1))],
      }),
    )

    expect(invalid.status).toBe(400)
    expect(endedByAssistant.status).toBe(400)
    expect(tooLong.status).toBe(400)
    await expect(invalid.json()).resolves.toEqual({
      error: VISITOR_CHAT_GENERIC_ERROR,
    })
    expect(insertMock).not.toHaveBeenCalled()
    expect(gemini.constructed).toBe(0)
  })

  it('drops a leading assistant turn, logs the question, and repairs the reply', async () => {
    const response = await POST(
      post({
        messages: [
          { role: 'assistant', content: 'welcome' },
          userTurn('first'),
          { role: 'assistant', content: 'earlier reply' },
          userTurn('second'),
        ],
      }),
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      reply: 'See https://mentorbridge.in',
    })
    expect(gemini.apiKey).toBe('unit-test-key')
    expect(gemini.sent).toBe('second')
    expect(gemini.history).toEqual([
      { role: 'user', parts: [{ text: 'first' }] },
      { role: 'model', parts: [{ text: 'earlier reply' }] },
    ])
    expect(gemini.systemInstruction).toContain('Ada | Engineer')
    expect(insertMock).toHaveBeenCalledWith({
      query: 'second',
      threadMessageCount: 4,
    })
  })

  it('trims a padded API key and still answers when the live snapshot fails', async () => {
    process.env.GEMINI_API_KEY = '  padded-key  '
    contextMock.mockRejectedValue(new Error('students down'))

    const response = await POST(post({ messages: [userTurn('hi')] }))

    expect(response.status).toBe(200)
    expect(gemini.apiKey).toBe('padded-key')
    expect(gemini.history).toEqual([])
    expect(gemini.systemInstruction).toContain('Snapshot temporarily unavailable')
    expect(gemini.systemInstruction).not.toContain('students down')
  })

  it('returns 502 for an empty model reply and 500 without leaking a thrown failure', async () => {
    gemini.reply = '   '
    const empty = await POST(post({ messages: [userTurn('hi')] }))

    expect(empty.status).toBe(502)
    await expect(empty.json()).resolves.toEqual({
      error: VISITOR_CHAT_GENERIC_ERROR,
    })
    expect(insertMock).toHaveBeenCalledTimes(1)

    gemini.reply = 'ok'
    gemini.sendError = 'socket hang up secret'
    const failed = await POST(post({ messages: [userTurn('hi')] }))
    const body = await failed.json()

    expect(failed.status).toBe(500)
    expect(body).toEqual({
      error:
        'The assistant could not respond just now. Please try again in a moment.',
    })
    expect(JSON.stringify(body)).not.toContain('secret')
  })
})
