import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMemberDashboardStudent } from './useMemberDashboardStudent'

const { fromMock, useUserMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  useUserMock: vi.fn(),
}))

vi.mock('@clerk/nextjs', () => ({
  useUser: useUserMock,
}))

vi.mock('@/lib/supabaseClient', () => ({
  supabase: { from: (...args: unknown[]) => fromMock(...args) },
}))

interface EmailAddress {
  id: string
  emailAddress: string
}

function mockStudentQuery(result: unknown) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  fromMock.mockReturnValue(query)
  return query
}

function mockUser(
  emailAddresses: EmailAddress[],
  primaryEmailAddressId: string | null,
) {
  useUserMock.mockReturnValue({
    user: { primaryEmailAddressId, emailAddresses },
  })
}

describe('useMemberDashboardStudent identity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('queries the primary address when it is not the first address', async () => {
    mockUser(
      [
        { id: 'email-old', emailAddress: 'old@example.com' },
        { id: 'email-primary', emailAddress: 'primary@example.com' },
      ],
      'email-primary',
    )
    const query = mockStudentQuery({ data: null, error: null })

    const { result } = renderHook(() => useMemberDashboardStudent())
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(query.eq).toHaveBeenCalledWith('email', 'primary@example.com')
    expect(query.eq).not.toHaveBeenCalledWith('email', 'old@example.com')
  })

  it('uses the first address when the primary id is missing', async () => {
    mockUser(
      [
        { id: 'email-1', emailAddress: 'fallback@example.com' },
        { id: 'email-2', emailAddress: 'second@example.com' },
      ],
      'missing',
    )
    const query = mockStudentQuery({ data: null, error: null })

    const { result } = renderHook(() => useMemberDashboardStudent())
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(query.eq).toHaveBeenCalledWith('email', 'fallback@example.com')
  })

  it('does not query when the account has no email addresses', async () => {
    mockUser([], null)

    const { result } = renderHook(() => useMemberDashboardStudent())
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(fromMock).not.toHaveBeenCalled()
    expect(result.current.profile).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it('leaves profile and error empty when the student row is missing', async () => {
    mockUser([{ id: 'email-1', emailAddress: 'ada@example.com' }], 'email-1')
    mockStudentQuery({ data: null, error: null })

    const { result } = renderHook(() => useMemberDashboardStudent())
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.profile).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it('replaces a non-Error database failure with a generic message', async () => {
    mockUser([{ id: 'email-1', emailAddress: 'ada@example.com' }], 'email-1')
    mockStudentQuery({
      data: null,
      error: { message: 'relation "students" does not exist' },
    })

    const { result } = renderHook(() => useMemberDashboardStudent())
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.profile).toBeNull()
    expect(result.current.error).toBe('Failed to load profile')
    expect(result.current.error).not.toContain('relation')
  })
})
