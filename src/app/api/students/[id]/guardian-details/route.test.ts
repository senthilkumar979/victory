import { NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

import { GET } from './route'

const GUARDIAN_COLUMNS = 'father_guardian_details, mother_details'

function guardianRequest() {
  return new Request(
    'http://localhost/api/students/student-1/guardian-details',
  )
}

function guardianParams(id = 'student-1') {
  return { params: Promise.resolve({ id }) }
}

function allowAdmin() {
  requireAdminMock.mockResolvedValue({
    context: { user: { id: 'admin-1' }, email: 'admin@example.com' },
  })
}

function studentQuery(result: { data: unknown; error: unknown }) {
  const maybeSingle = vi.fn().mockResolvedValue(result)
  const eq = vi.fn().mockReturnValue({ maybeSingle })
  const select = vi.fn().mockReturnValue({ eq })
  const from = vi.fn().mockReturnValue({ select })
  dbState.client = { from }
  return { from, select, eq }
}

describe('GET /api/students/[id]/guardian-details', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    dbState.client = null
    allowAdmin()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('returns the admin gate and does not read guardian fields', async () => {
    const denied = NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    requireAdminMock.mockResolvedValue({ response: denied })
    const { from } = studentQuery({ data: { father_guardian_details: 'secret' }, error: null })

    const response = await GET(guardianRequest(), guardianParams())

    expect(response).toBe(denied)
    expect(from).not.toHaveBeenCalled()
  })

  it('returns 503 when the admin database is not configured', async () => {
    const response = await GET(guardianRequest(), guardianParams())

    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toEqual({
      error: 'Server database is not configured.',
    })
  })

  it('loads only the two guardian columns for that student', async () => {
    const { select, eq } = studentQuery({
      data: {
        father_guardian_details: 'Ada Senior',
        mother_details: 'Grace',
      },
      error: null,
    })

    const response = await GET(guardianRequest(), guardianParams('student-9'))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      fatherGuardianDetails: 'Ada Senior',
      motherDetails: 'Grace',
    })
    expect(select).toHaveBeenCalledWith(GUARDIAN_COLUMNS)
    expect(eq).toHaveBeenCalledWith('id', 'student-9')
  })

  it('turns null guardian fields into empty strings', async () => {
    studentQuery({
      data: { father_guardian_details: null, mother_details: null },
      error: null,
    })

    const response = await GET(guardianRequest(), guardianParams())

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      fatherGuardianDetails: '',
      motherDetails: '',
    })
  })

  it('returns 404 when the student row is missing', async () => {
    studentQuery({ data: null, error: null })

    const response = await GET(guardianRequest(), guardianParams())

    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({
      error: 'Student not found.',
    })
  })

  it('hides the database error behind a generic message', async () => {
    studentQuery({
      data: null,
      error: { message: 'password authentication failed' },
    })

    const response = await GET(guardianRequest(), guardianParams())
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body).toEqual({ error: 'Could not load guardian details.' })
    expect(JSON.stringify(body)).not.toContain('password')
  })
})
