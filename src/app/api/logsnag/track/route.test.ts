import { beforeEach, describe, expect, it, vi } from 'vitest'

import { POST } from './route'

const { authMock, publishMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  publishMock: vi.fn(),
}))

vi.mock('server-only', () => ({}))

vi.mock('@clerk/nextjs/server', () => ({
  auth: authMock,
}))

vi.mock('@/lib/logsnag/publish', () => ({
  publishLogSnagEvent: publishMock,
}))

function post(body: unknown, raw = false) {
  return POST(
    new Request('http://localhost/api/logsnag/track', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: raw ? String(body) : JSON.stringify(body),
    }),
  )
}

describe('POST /api/logsnag/track', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authMock.mockResolvedValue({ userId: 'user-1' })
    publishMock.mockResolvedValue({ ok: true })
  })

  it('rejects invalid JSON, channels, and blank events before publishing', async () => {
    const invalidJson = await post('{', true)
    const badChannel = await post({ channel: ' page views ', event: 'Open' })
    const underscore = await post({ channel: '_hidden', event: 'Open' })
    const tooLong = await post({
      channel: `a${'b'.repeat(40)}`,
      event: 'Open',
    })
    const blankEvent = await post({ channel: 'page-views', event: '   ' })
    const oversizedEvent = await post({
      channel: 'page-views',
      event: 'e'.repeat(121),
    })

    expect(invalidJson.status).toBe(400)
    await expect(invalidJson.json()).resolves.toEqual({
      error: 'Invalid JSON body',
    })
    for (const response of [badChannel, underscore, tooLong]) {
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
        error: 'Invalid or missing channel',
      })
    }
    for (const response of [blankEvent, oversizedEvent]) {
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({ error: 'Invalid event' })
    }
    expect(publishMock).not.toHaveBeenCalled()
  })

  it('publishes a trimmed channel and drops unsafe tag values', async () => {
    const response = await post({
      channel: '  page-views  ',
      description: '  Opened awards  ',
      icon: '123456789',
      tags: {
        UserId: 'ada',
        count: 2,
        ok: true,
        nested: { secret: 'nope' },
        ['k'.repeat(41)]: 'drop-me',
      },
    })

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ok: true })
    expect(publishMock).toHaveBeenCalledWith({
      channel: 'page-views',
      event: 'Page view',
      description: 'Opened awards',
      icon: '12345678',
      user_id: 'user-1',
      tags: { userid: 'ada', count: 2, ok: true },
    })
    expect(JSON.stringify(publishMock.mock.calls)).not.toContain('nope')
    expect(JSON.stringify(publishMock.mock.calls)).not.toContain('drop-me')
  })

  it('reports a skipped publish without a user id', async () => {
    authMock.mockResolvedValue({ userId: null })
    publishMock.mockResolvedValue({ ok: false, skipped: true })

    const response = await post({ channel: 'page-views', event: 'Open' })

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ok: true, skipped: true })
    expect(publishMock).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'page-views',
        event: 'Open',
        user_id: undefined,
        tags: undefined,
      }),
    )
  })

  it('returns 502 when publishing fails', async () => {
    publishMock.mockResolvedValue({
      ok: false,
      error: 'LogSnag publish failed',
    })

    const response = await post({ channel: 'page-views', event: 'Open' })

    expect(response.status).toBe(502)
    await expect(response.json()).resolves.toEqual({
      error: 'LogSnag publish failed',
    })
  })
})
