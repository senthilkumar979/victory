import { NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authenticateMobileAdminMock, getMobileDbMock } = vi.hoisted(() => ({
  authenticateMobileAdminMock: vi.fn(),
  getMobileDbMock: vi.fn(),
}))

vi.mock('server-only', () => ({}))

vi.mock('@/lib/auth/authenticateMobileRequest', () => ({
  authenticateMobileAdmin: authenticateMobileAdminMock,
}))

vi.mock('@/lib/mobile/mobileApiUtils', async () => {
  const actual = await vi.importActual<typeof import('@/lib/mobile/mobileApiUtils')>(
    '@/lib/mobile/mobileApiUtils',
  )
  return { ...actual, getMobileDb: getMobileDbMock }
})

import {
  createAdminCrudHandlers,
  createAdminCrudIdHandlers,
} from './createAdminCrudHandlers'
import { MobileServiceError } from '@/lib/mobile/mobileApiUtils'

const partners = createAdminCrudHandlers('partners')
const partnerRows = createAdminCrudIdHandlers('partners')
const rowContext = { params: Promise.resolve({ id: 'row-9' }) }

describe('admin CRUD access', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authenticateMobileAdminMock.mockResolvedValue({
      user: { id: 'admin-1' },
      email: 'admin@example.com',
      userId: 'admin-1',
    })
  })

  it('returns the admin gate and does not touch the database', async () => {
    const error = NextResponse.json(
      { error: 'Forbidden', code: 'FORBIDDEN' },
      { status: 403 },
    )
    authenticateMobileAdminMock.mockResolvedValue({ error })

    const listed = await partners.GET(new Request('http://localhost/partners'))
    const created = await partners.POST(
      new Request('http://localhost/partners', {
        method: 'POST',
        body: JSON.stringify({ name: 'Acme' }),
      }),
    )
    const updated = await partnerRows.PATCH(
      new Request('http://localhost/partners/row-9', {
        method: 'PATCH',
        body: JSON.stringify({ name: 'Acme' }),
      }),
      rowContext,
    )
    const removed = await partnerRows.DELETE(
      new Request('http://localhost/partners/row-9', { method: 'DELETE' }),
      rowContext,
    )

    expect(listed).toBe(error)
    expect(created).toBe(error)
    expect(updated).toBe(error)
    expect(removed).toBe(error)
    expect(getMobileDbMock).not.toHaveBeenCalled()
  })

  it('lists the requested table with the parsed page and an empty fallback', async () => {
    const range = vi.fn().mockResolvedValue({ data: null, error: null, count: 0 })
    const order = vi.fn(() => ({ range }))
    const select = vi.fn(() => ({ order }))
    const from = vi.fn(() => ({ select }))
    getMobileDbMock.mockReturnValue({ from })

    const response = await createAdminCrudHandlers('awards').GET(
      new Request('http://localhost/awards?page=2&limit=5'),
    )

    expect(response.status).toBe(200)
    expect(from).toHaveBeenCalledWith('awards')
    expect(select).toHaveBeenCalledWith('*', { count: 'exact' })
    expect(order).toHaveBeenCalledWith('id', { ascending: false })
    expect(range).toHaveBeenCalledWith(5, 9)
    await expect(response.json()).resolves.toEqual({
      data: [],
      pagination: {
        page: 2,
        limit: 5,
        totalCount: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: true,
      },
    })
  })

  it('returns 503 when the database client is not configured', async () => {
    getMobileDbMock.mockImplementation(() => {
      throw new MobileServiceError(
        'Server database is not configured.',
        503,
        'SERVICE_UNAVAILABLE',
      )
    })

    const response = await partners.GET(new Request('http://localhost/partners'))

    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toEqual({
      error: 'Server database is not configured.',
      code: 'SERVICE_UNAVAILABLE',
      details: {},
    })
  })
})
