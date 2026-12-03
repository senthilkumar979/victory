import { NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { GET } from './route'

const { requireAdminMock, dbState } = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  dbState: {
    client: null as null | { from: ReturnType<typeof vi.fn> },
  },
}))

vi.mock('server-only', () => ({}))

vi.mock('@/lib/auth/requireAuth', () => ({
  requireAdmin: requireAdminMock,
}))

vi.mock('@/lib/supabaseAdmin', () => ({
  get supabaseAdmin() {
    return dbState.client
  },
}))

function allowAdmin() {
  requireAdminMock.mockResolvedValue({
    context: { email: 'admin@example.com' },
  })
}

describe('GET /api/admin/visitor-chat-queries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    dbState.client = null
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('returns the admin gate and does not query visitor transcripts', async () => {
    const from = vi.fn()
    dbState.client = { from }
    requireAdminMock.mockResolvedValue({
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    })

    const response = await GET()

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({ error: 'Forbidden' })
    expect(from).not.toHaveBeenCalled()
  })

  it('returns 503 when the service database is not configured', async () => {
    allowAdmin()

    const response = await GET()

    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toEqual({
      error: 'Server database is not configured.',
    })
  })

  it('reads the latest 500 queries and turns a null result into an empty list', async () => {
    allowAdmin()
    const limit = vi.fn().mockResolvedValue({ data: null, error: null })
    const order = vi.fn(() => ({ limit }))
    const select = vi.fn(() => ({ order }))
    const from = vi.fn(() => ({ select }))
    dbState.client = { from }

    const response = await GET()

    expect(from).toHaveBeenCalledWith('visitor_chat_queries')
    expect(select).toHaveBeenCalledWith(
      'id, created_at, query_text, thread_message_count',
    )
    expect(order).toHaveBeenCalledWith('created_at', { ascending: false })
    expect(limit).toHaveBeenCalledWith(500)
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ queries: [] })
  })

  it('hides database error text from the response', async () => {
    allowAdmin()
    const limit = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'password authentication failed' },
    })
    const order = vi.fn(() => ({ limit }))
    const select = vi.fn(() => ({ order }))
    dbState.client = { from: vi.fn(() => ({ select })) }

    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body).toEqual({ error: 'Could not load visitor queries.' })
    expect(JSON.stringify(body)).not.toContain('password authentication failed')
  })
})
