import type { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GET } from './route'

const { adminFrom, anonFrom, dbState } = vi.hoisted(() => {
  const adminFrom = vi.fn()
  const anonFrom = vi.fn()
  return {
    adminFrom,
    anonFrom,
    dbState: { admin: null as null | { from: typeof adminFrom } },
  }
})

vi.mock('@/lib/supabaseAdmin', () => ({
  get supabaseAdmin() {
    return dbState.admin
  },
}))

vi.mock('@/lib/supabaseClient', () => ({
  supabase: { from: (...args: unknown[]) => anonFrom(...args) },
}))

interface StudentRow {
  medium_username: string | null
}

const originalVercelUrl = process.env.VERCEL_URL
const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL

function makeRequest(headers: Record<string, string>): NextRequest {
  return { headers: new Headers(headers) } as NextRequest
}

function restoreEnvValue(key: 'VERCEL_URL' | 'NEXT_PUBLIC_APP_URL', value?: string) {
  if (value === undefined) {
    delete process.env[key]
    return
  }
  process.env[key] = value
}

function setupStudentsQuery(
  from: ReturnType<typeof vi.fn>,
  rows: StudentRow[],
  count = rows.length,
  rowResult?: { data: StudentRow[] | null; error: { message: string } | null },
) {
  const limitMock = vi.fn().mockResolvedValue(rowResult ?? { data: rows, error: null })
  const gteMock = vi.fn(() => ({ limit: limitMock }))
  const orderMock = vi.fn(() => ({ gte: gteMock }))
  const rowsSelectMock = vi.fn(() => ({ order: orderMock }))
  const countSelectMock = vi.fn().mockResolvedValue({ count })

  from
    .mockReturnValueOnce({ select: countSelectMock })
    .mockReturnValueOnce({ select: rowsSelectMock })
}

function stubFetch(impl: (...args: unknown[]) => Promise<Response> | Response) {
  const fetchMock = vi.fn(impl)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function stubAddBlogOk() {
  return stubFetch(async () =>
    new Response(
      JSON.stringify({
        success: true,
        message: 'ok',
        data: { added: 0, skipped: 0, errors: [], total: 0 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ),
  )
}

async function getSync(startingIndex: string, headers: Record<string, string> = {}) {
  const response = await GET(makeRequest(headers), {
    params: Promise.resolve({ startingIndex }),
  })
  const body = await response.json()
  return { response, body }
}

describe('GET /api/sync-blogs origin and failure edges', () => {
  beforeEach(() => {
    adminFrom.mockReset()
    anonFrom.mockReset()
    dbState.admin = null
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    restoreEnvValue('VERCEL_URL', originalVercelUrl)
    restoreEnvValue('NEXT_PUBLIC_APP_URL', originalAppUrl)
  })

  it.each([
    {
      name: 'uses https for a public host',
      headers: { host: 'www.mentorbridge.in' },
      env: { VERCEL_URL: 'decoy.vercel.app', NEXT_PUBLIC_APP_URL: 'https://decoy.example' },
      url: 'https://www.mentorbridge.in/api/add-blog',
    },
    {
      name: 'keeps an explicit forwarded proto',
      headers: { host: 'www.mentorbridge.in', 'x-forwarded-proto': 'http' },
      env: {},
      url: 'http://www.mentorbridge.in/api/add-blog',
    },
    {
      name: 'lets forwarded proto override the local http default',
      headers: { host: 'localhost:3001', 'x-forwarded-proto': 'https' },
      env: {},
      url: 'https://localhost:3001/api/add-blog',
    },
    {
      name: 'uses http for an ipv4 loopback host',
      headers: { host: '127.0.0.1:3001' },
      env: {},
      url: 'http://127.0.0.1:3001/api/add-blog',
    },
    {
      name: 'uses http for an ipv6 loopback host',
      headers: { host: '[::1]:3001' },
      env: {},
      url: 'http://[::1]:3001/api/add-blog',
    },
  ])('$name', async ({ headers, env, url }) => {
    restoreEnvValue('VERCEL_URL', env.VERCEL_URL)
    restoreEnvValue('NEXT_PUBLIC_APP_URL', env.NEXT_PUBLIC_APP_URL)
    setupStudentsQuery(anonFrom, [{ medium_username: 'ada' }])
    const fetchMock = stubAddBlogOk()

    await getSync('12', headers)

    expect(fetchMock).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('prefers VERCEL_URL when the request has no host', async () => {
    process.env.VERCEL_URL = 'victory-abc.vercel.app'
    process.env.NEXT_PUBLIC_APP_URL = 'https://www.mentorbridge.in'
    setupStudentsQuery(anonFrom, [{ medium_username: 'ada' }])
    const fetchMock = stubAddBlogOk()

    await getSync('12')

    expect(fetchMock).toHaveBeenCalledWith(
      'https://victory-abc.vercel.app/api/add-blog',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('uses NEXT_PUBLIC_APP_URL unchanged when VERCEL_URL is unset', async () => {
    delete process.env.VERCEL_URL
    process.env.NEXT_PUBLIC_APP_URL = 'https://www.mentorbridge.in'
    setupStudentsQuery(anonFrom, [{ medium_username: 'ada' }])
    const fetchMock = stubAddBlogOk()

    await getSync('12')

    expect(fetchMock).toHaveBeenCalledWith(
      'https://www.mentorbridge.in/api/add-blog',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('falls back to localhost when no host or app URL is configured', async () => {
    delete process.env.VERCEL_URL
    delete process.env.NEXT_PUBLIC_APP_URL
    setupStudentsQuery(anonFrom, [{ medium_username: 'ada' }])
    const fetchMock = stubAddBlogOk()

    await getSync('12')

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/api/add-blog',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('rejects a non-numeric starting index before querying students', async () => {
    const fetchMock = stubAddBlogOk()

    const { response, body } = await getSync('nope', { host: 'localhost:3001' })

    expect(response.status).toBe(400)
    expect(body.message).toBe('Invalid startingIndex')
    expect(anonFrom).not.toHaveBeenCalled()
    expect(adminFrom).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('hides student query failures and does not call add-blog', async () => {
    setupStudentsQuery(anonFrom, [], 3, {
      data: null,
      error: { message: 'relation "students" does not exist' },
    })
    const fetchMock = stubAddBlogOk()

    const { response, body } = await getSync('12', { host: 'localhost:3001' })

    expect(response.status).toBe(500)
    expect(body.message).toBe('Failed to fetch students')
    expect(JSON.stringify(body)).not.toContain('relation')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('records an add-blog JSON error message', async () => {
    setupStudentsQuery(anonFrom, [{ medium_username: 'ada' }])
    stubFetch(async () =>
      new Response(JSON.stringify({ message: 'Username required' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const { body } = await getSync('12', { host: 'localhost:3001' })

    expect(body.success).toBe(true)
    expect(body.data.results).toEqual([
      { username: 'ada', added: 0, skipped: 0, error: 'Username required' },
    ])
  })

  it('records the status text when add-blog JSON has no message', async () => {
    setupStudentsQuery(anonFrom, [{ medium_username: 'ada' }])
    stubFetch(async () =>
      new Response(JSON.stringify({}), {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'content-type': 'application/json' },
      }),
    )

    const { body } = await getSync('12', { host: 'localhost:3001' })

    expect(body.data.results[0].error).toBe('Service Unavailable')
  })

  it('records a thrown fetch error and a non-Error rejection', async () => {
    setupStudentsQuery(anonFrom, [{ medium_username: 'ada' }, { medium_username: 'grace' }])
    const fetchMock = stubFetch(async () => new Response(''))
    fetchMock
      .mockRejectedValueOnce(new Error('network down'))
      .mockRejectedValueOnce('socket reset')

    const { body } = await getSync('12', { host: 'localhost:3001' })

    expect(body.data.results).toEqual([
      { username: 'ada', added: 0, skipped: 0, error: 'network down' },
      { username: 'grace', added: 0, skipped: 0, error: 'Unknown error' },
    ])
  })

  it('joins item errors and sums added and skipped counts', async () => {
    setupStudentsQuery(anonFrom, [{ medium_username: 'ada' }])
    stubFetch(async () =>
      new Response(
        JSON.stringify({
          success: true,
          message: 'ok',
          data: { added: 1, skipped: 2, errors: ['dup', 'bad date'], total: 3 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const { body } = await getSync('12', { host: 'localhost:3001' })

    expect(body.data.totalAdded).toBe(1)
    expect(body.data.totalSkipped).toBe(2)
    expect(body.data.results[0].error).toBe('dup; bad date')
  })

  it('explains an empty admin page without mentioning the service role', async () => {
    dbState.admin = { from: adminFrom }
    setupStudentsQuery(adminFrom, [], 4)
    const fetchMock = stubAddBlogOk()

    const { body } = await getSync('61', { host: 'localhost:3001' })

    expect(body.success).toBe(true)
    expect(body.message).toContain('No students with serial_no ≥ 61')
    expect(body.message).not.toContain('SUPABASE_SERVICE_ROLE_KEY')
    expect(anonFrom).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('warns and names the service role when the anon client returns no rows', async () => {
    setupStudentsQuery(anonFrom, [], 0)
    const fetchMock = stubAddBlogOk()

    const { body } = await getSync('61', { host: 'localhost:3001' })

    expect(body.message).toContain('SUPABASE_SERVICE_ROLE_KEY')
    expect(console.warn).toHaveBeenCalled()
    expect(adminFrom).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('hides unexpected database exceptions from the response', async () => {
    anonFrom.mockImplementation(() => {
      throw new Error('service role leaked')
    })

    const { response, body } = await getSync('12', { host: 'localhost:3001' })

    expect(response.status).toBe(500)
    expect(body.message).toBe('An unexpected error occurred')
    expect(body.data.startingIndex).toBe(0)
    expect(JSON.stringify(body)).not.toContain('service role leaked')
  })
})
