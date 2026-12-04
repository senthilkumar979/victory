import { NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { listCohortsMock, requireAuthMock } = vi.hoisted(() => ({
  listCohortsMock: vi.fn(),
  requireAuthMock: vi.fn(),
}))

vi.mock('server-only', () => ({}))

vi.mock('@/lib/assignments/assignmentService', () => ({
  listCohorts: listCohortsMock,
}))

vi.mock('@/lib/auth/requireAuth', () => ({
  requireAuth: requireAuthMock,
}))

import { GET } from './route'

describe('GET /api/cohorts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    requireAuthMock.mockResolvedValue({
      context: { user: { id: 'user-1' }, email: 'ada@example.com' },
    })
  })

  it('returns the auth response and does not list cohorts', async () => {
    const denied = NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    requireAuthMock.mockResolvedValue({ response: denied })

    const response = await GET()

    expect(response).toBe(denied)
    expect(listCohortsMock).not.toHaveBeenCalled()
  })

  it('returns the cohort list for a signed-in user', async () => {
    listCohortsMock.mockResolvedValue([{ id: 'cohort-1', name: 'TS Batch' }])

    const response = await GET()

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      cohorts: [{ id: 'cohort-1', name: 'TS Batch' }],
    })
  })

  it('hides the database error behind a generic message', async () => {
    listCohortsMock.mockRejectedValue(new Error('password authentication failed'))

    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body).toEqual({ error: 'Could not load cohorts.' })
    expect(JSON.stringify(body)).not.toContain('password')
  })
})
