import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('server-only', () => ({}))

const { authenticateMobileAdminMock, getStudentByIdMock, updateStudentMock } =
  vi.hoisted(() => ({
    authenticateMobileAdminMock: vi.fn(),
    getStudentByIdMock: vi.fn(),
    updateStudentMock: vi.fn(),
  }))

vi.mock('@/lib/auth/authenticateMobileRequest', () => ({
  authenticateMobileAdmin: authenticateMobileAdminMock,
}))

vi.mock('@/lib/mobile/studentService', () => ({
  getStudentById: getStudentByIdMock,
  updateStudent: updateStudentMock,
}))

import { GET, PATCH } from '@/app/api/mobile/v1/admin/students/[id]/route'
import { MobileServiceError } from '@/lib/mobile/mobileApiUtils'

const context = { params: Promise.resolve({ id: 'student-9' }) }

function patchRequest(body: unknown): Request {
  return new Request('http://localhost/api/mobile/v1/admin/students/student-9', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const validBody = {
  name: 'Ada',
  email: 'ada@example.com',
  role: 'Engineer',
  cohortId: 'cohort-9',
}

describe('admin student route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authenticateMobileAdminMock.mockResolvedValue({
      userId: 'admin-1',
      email: 'admin@example.com',
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns the admin auth response without reading or writing', async () => {
    const error = NextResponse.json(
      { error: 'Forbidden', code: 'FORBIDDEN' },
      { status: 403 },
    )
    authenticateMobileAdminMock.mockResolvedValue({ error })

    const getResponse = await GET(new Request('http://localhost/students/student-9'), context)
    const patchResponse = await PATCH(patchRequest(validBody), context)

    expect(getResponse).toBe(error)
    expect(patchResponse).toBe(error)
    expect(getStudentByIdMock).not.toHaveBeenCalled()
    expect(updateStudentMock).not.toHaveBeenCalled()
  })

  it('rejects a blank name, email, or role before updating', async () => {
    const response = await PATCH(
      patchRequest({ ...validBody, role: '   ' }),
      context,
    )

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error: 'name, email, and role are required',
      code: 'VALIDATION_ERROR',
    })
    expect(updateStudentMock).not.toHaveBeenCalled()
  })

  it('rejects a missing cohort before updating', async () => {
    const response = await PATCH(
      patchRequest({ name: 'Ada', email: 'ada@example.com', role: 'Engineer' }),
      context,
    )

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error: 'cohortId is required',
      code: 'VALIDATION_ERROR',
    })
    expect(updateStudentMock).not.toHaveBeenCalled()
  })

  it('updates the route student and hides database errors', async () => {
    updateStudentMock.mockResolvedValueOnce({ id: 'student-9', name: 'Ada' })

    const saved = await PATCH(patchRequest(validBody), context)

    expect(updateStudentMock).toHaveBeenCalledWith('student-9', validBody)
    expect(saved.status).toBe(200)
    await expect(saved.json()).resolves.toEqual({
      data: { id: 'student-9', name: 'Ada' },
    })

    updateStudentMock.mockRejectedValueOnce(
      new MobileServiceError('Student not found', 404, 'NOT_FOUND'),
    )
    const missing = await PATCH(patchRequest(validBody), context)
    expect(missing.status).toBe(404)
    await expect(missing.json()).resolves.toEqual({
      error: 'Student not found',
      code: 'NOT_FOUND',
      details: {},
    })

    updateStudentMock.mockRejectedValueOnce(
      new Error('password authentication failed'),
    )
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const leaked = await PATCH(patchRequest(validBody), context)
    expect(leaked.status).toBe(500)
    const body = await leaked.json()
    expect(body).toEqual({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR',
    })
    expect(JSON.stringify(body)).not.toContain('password authentication failed')
  })
})
