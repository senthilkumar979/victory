import { beforeEach, describe, expect, it, vi } from 'vitest'

const { listCohortsMock } = vi.hoisted(() => ({
  listCohortsMock: vi.fn(),
}))

vi.mock('@/lib/assignments/assignmentService', () => ({
  listCohorts: listCohortsMock,
}))

import { GET } from './route'

describe('GET /api/public/cohorts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('returns the cohort list from the shared reader', async () => {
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
