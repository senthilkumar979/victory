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

const partners = createAdminCrudHandlers('partners')
const partnerRows = createAdminCrudIdHandlers('partners')
const rowContext = { params: Promise.resolve({ id: 'row-9' }) }

describe('admin CRUD writes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authenticateMobileAdminMock.mockResolvedValue({
      user: { id: 'admin-1' },
      email: 'admin@example.com',
      userId: 'admin-1',
    })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('inserts the JSON body and hides a broken payload', async () => {
    const single = vi.fn().mockResolvedValue({
      data: { id: 'p1', name: 'Acme' },
      error: null,
    })
    const insert = vi.fn(() => ({ select: vi.fn(() => ({ single })) }))
    getMobileDbMock.mockReturnValue({ from: vi.fn(() => ({ insert })) })

    const created = await partners.POST(
      new Request('http://localhost/partners', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: ' Acme ' }),
      }),
    )

    expect(created.status).toBe(201)
    expect(insert).toHaveBeenCalledWith({ name: ' Acme ' })
    await expect(created.json()).resolves.toEqual({
      data: { id: 'p1', name: 'Acme' },
    })

    const invalid = await partners.POST(
      new Request('http://localhost/partners', { method: 'POST', body: '{' }),
    )
    const invalidBody = await invalid.json()

    expect(invalid.status).toBe(500)
    expect(invalidBody).toEqual({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR',
    })
    expect(JSON.stringify(invalidBody)).not.toContain('JSON')
  })

  it('hides list and delete failures and reports a missing row as not found', async () => {
    const range = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'password authentication failed' },
      count: null,
    })
    getMobileDbMock.mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({ order: vi.fn(() => ({ range })) })),
      })),
    })

    const listed = await partners.GET(new Request('http://localhost/partners'))
    const listBody = await listed.json()

    expect(listed.status).toBe(500)
    expect(listBody).toEqual({
      error: 'Could not load partners.',
      code: 'INTERNAL_ERROR',
      details: {},
    })
    expect(JSON.stringify(listBody)).not.toContain('password')

    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null })
    const matchId = vi.fn(() => ({
      select: vi.fn(() => ({ maybeSingle })),
    }))
    const update = vi.fn(() => ({ eq: matchId }))
    getMobileDbMock.mockReturnValue({ from: vi.fn(() => ({ update })) })

    const missing = await partnerRows.PATCH(
      new Request('http://localhost/partners/row-9', {
        method: 'PATCH',
        body: JSON.stringify({ name: 'Acme' }),
      }),
      rowContext,
    )

    expect(update).toHaveBeenCalledWith({ name: 'Acme' })
    expect(matchId).toHaveBeenCalledWith('id', 'row-9')
    expect(missing.status).toBe(404)
    await expect(missing.json()).resolves.toEqual({
      error: 'Not found',
      code: 'NOT_FOUND',
      details: {},
    })

    const deleteEq = vi.fn().mockResolvedValue({
      error: { message: 'fk violation secret' },
    })
    getMobileDbMock.mockReturnValue({
      from: vi.fn(() => ({ delete: vi.fn(() => ({ eq: deleteEq })) })),
    })

    const removed = await partnerRows.DELETE(
      new Request('http://localhost/partners/row-9', { method: 'DELETE' }),
      rowContext,
    )
    const deleteBody = await removed.json()

    expect(deleteEq).toHaveBeenCalledWith('id', 'row-9')
    expect(removed.status).toBe(500)
    expect(deleteBody.error).toBe('Could not delete partners row.')
    expect(JSON.stringify(deleteBody)).not.toContain('secret')
  })
})
