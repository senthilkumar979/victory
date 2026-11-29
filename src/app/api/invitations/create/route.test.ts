import { NextRequest, NextResponse } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { requireAdminMock, createInvitationMock } = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  createInvitationMock: vi.fn(),
}))

vi.mock('@/lib/auth/requireAuth', () => ({
  requireAdmin: requireAdminMock,
}))

vi.mock('@clerk/nextjs/server', () => ({
  clerkClient: async () => ({
    invitations: { createInvitation: createInvitationMock },
  }),
}))

import { POST } from '@/app/api/invitations/create/route'

const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL

function post(body: string): NextRequest {
  return new NextRequest('http://localhost/api/invitations/create', {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json' },
  })
}

function allowAdmin(): void {
  requireAdminMock.mockResolvedValue({
    context: { user: { id: 'admin-1' }, email: 'admin@example.com' },
  })
}

describe('POST /api/invitations/create', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    allowAdmin()
    delete process.env.NEXT_PUBLIC_APP_URL
  })

  afterEach(() => {
    vi.restoreAllMocks()
    if (originalAppUrl === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL
      return
    }
    process.env.NEXT_PUBLIC_APP_URL = originalAppUrl
  })

  it('returns the admin gate response without creating an invitation', async () => {
    requireAdminMock.mockResolvedValue({
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    })

    const response = await POST(post('{"emailAddress":"ada@example.com"}'))

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({ error: 'Forbidden' })
    expect(createInvitationMock).not.toHaveBeenCalled()
  })

  it('rejects invalid JSON and a blank email before calling Clerk', async () => {
    const invalid = await POST(post('{'))
    expect(invalid.status).toBe(400)
    await expect(invalid.json()).resolves.toEqual({ error: 'Invalid JSON body' })

    const blank = await POST(post('{"emailAddress":"   "}'))
    expect(blank.status).toBe(400)
    await expect(blank.json()).resolves.toEqual({
      error: 'Email address is required',
    })
    expect(createInvitationMock).not.toHaveBeenCalled()
  })

  it('trims the address and uses the configured sign-up redirect', async () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.com'
    createInvitationMock.mockResolvedValue({ id: 'inv_1' })

    const response = await POST(
      post('{"emailAddress":"  Ada@Example.com  "}'),
    )

    expect(response.status).toBe(201)
    await expect(response.json()).resolves.toEqual({
      invitation: { id: 'inv_1' },
    })
    expect(createInvitationMock).toHaveBeenCalledWith({
      emailAddress: 'Ada@Example.com',
      redirectUrl: 'https://app.example.com/sign-up',
      publicMetadata: { role: 'student' },
    })
  })

  it('keeps an empty app URL instead of substituting the production default', async () => {
    process.env.NEXT_PUBLIC_APP_URL = ''
    createInvitationMock.mockResolvedValue({ id: 'inv_2' })

    await POST(post('{"emailAddress":"ada@example.com"}'))

    expect(createInvitationMock).toHaveBeenCalledWith(
      expect.objectContaining({ redirectUrl: '/sign-up' }),
    )
  })

  it('uses the production sign-up URL when the app URL is unset', async () => {
    createInvitationMock.mockResolvedValue({ id: 'inv_3' })

    await POST(post('{"emailAddress":"ada@example.com"}'))

    expect(createInvitationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        redirectUrl: 'https://mentorbridge.in/sign-up',
      }),
    )
  })

  it('rewrites duplicate Clerk errors and hides non-Error failures', async () => {
    createInvitationMock.mockRejectedValueOnce(
      new Error('Invitation ALREADY exists'),
    )
    const duplicate = await POST(post('{"emailAddress":"ada@example.com"}'))
    expect(duplicate.status).toBe(500)
    await expect(duplicate.json()).resolves.toEqual({
      error: 'A user or invitation with this email already exists.',
    })

    createInvitationMock.mockRejectedValueOnce(new Error('Clerk timeout'))
    const other = await POST(post('{"emailAddress":"ada@example.com"}'))
    await expect(other.json()).resolves.toEqual({ error: 'Clerk timeout' })

    createInvitationMock.mockRejectedValueOnce('busy')
    const unknown = await POST(post('{"emailAddress":"ada@example.com"}'))
    await expect(unknown.json()).resolves.toEqual({
      error: 'Failed to create invitation',
    })
  })
})
