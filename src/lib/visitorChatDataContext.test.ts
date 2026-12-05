import { beforeEach, describe, expect, it, vi } from 'vitest'

const { dbState, publicFrom } = vi.hoisted(() => ({
  dbState: { client: null as { from: ReturnType<typeof vi.fn> } | null },
  publicFrom: vi.fn(),
}))

vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<string>) => fn,
}))

vi.mock('@/lib/supabaseAdmin', () => ({
  get supabaseAdmin() {
    return dbState.client
  },
}))

vi.mock('@/lib/supabaseClient', () => ({
  get supabase() {
    return { from: publicFrom }
  },
}))

import { getCachedVisitorChatDataContext } from './visitorChatDataContext'

function studentChain(result: {
  data: unknown[] | null
  error: { message: string } | null
}) {
  const secondOrder = vi.fn().mockResolvedValue(result)
  const firstOrder = vi.fn().mockReturnValue({ order: secondOrder })
  const select = vi.fn().mockReturnValue({ order: firstOrder })
  return { select, firstOrder, secondOrder }
}

function blogChain(result: {
  data: unknown[] | null
  error: { message: string } | null
}) {
  const limit = vi.fn().mockResolvedValue(result)
  const order = vi.fn().mockReturnValue({ limit })
  const select = vi.fn().mockReturnValue({ order })
  return { select, order, limit }
}

function mockDb(options: {
  students: { data: unknown[] | null; error: { message: string } | null }
  blogs: { data: unknown[] | null; error: { message: string } | null }
}) {
  const students = studentChain(options.students)
  const blogs = blogChain(options.blogs)
  const from = vi.fn((table: string) =>
    table === 'students' ? students : blogs,
  )
  dbState.client = { from }
  return { from, students, blogs }
}

describe('getCachedVisitorChatDataContext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    dbState.client = null
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('returns an empty snapshot and skips blogs when students cannot be loaded', async () => {
    const { blogs } = mockDb({
      students: { data: null, error: { message: 'password authentication failed' } },
      blogs: {
        data: [{ title: 'Should not appear', link: '/x', published_date: '2026-01-01' }],
        error: null,
      },
    })

    await expect(getCachedVisitorChatDataContext()).resolves.toBe('')
    expect(blogs.select).not.toHaveBeenCalled()
    expect(publicFrom).not.toHaveBeenCalled()
  })

  it('uses the public client when the service-role client is missing', async () => {
    const students = studentChain({ data: [], error: null })
    const blogs = blogChain({ data: [], error: null })
    publicFrom.mockImplementation((table: string) =>
      table === 'students' ? students : blogs,
    )

    await expect(getCachedVisitorChatDataContext()).resolves.toBe('')
    expect(publicFrom).toHaveBeenCalledWith('students')
  })

  it('parses skills and keeps student lines when the blog query fails', async () => {
    const { students } = mockDb({
      students: {
        data: [
          {
            id: 's1',
            name: 'Ada',
            role: 'Engineer',
            company: 'Acme',
            batch: 4,
            summary: '  Built  compilers   ',
            skill_sets: '["React", " Node "]',
          },
          {
            id: 's2',
            name: null,
            role: null,
            company: null,
            batch: null,
            summary: null,
            skill_sets: '{not-json',
          },
        ],
        error: null,
      },
      blogs: { data: null, error: { message: 'blogs down' } },
    })

    const text = await getCachedVisitorChatDataContext()

    expect(students.firstOrder).toHaveBeenCalledWith('batch', { ascending: false })
    expect(students.secondOrder).toHaveBeenCalledWith('name', { ascending: true })
    expect(text).toContain(
      'Ada | Engineer | Acme | Batch 4 | Skills: React, Node | Summary: Built compilers | Profile: https://www.mentorbridge.in/students/s1',
    )
    expect(text).toContain(
      '(unnamed) | — | — | Batch — | Skills: — | Profile: https://www.mentorbridge.in/students/s2',
    )
    expect(text).not.toContain('Blog posts')
    expect(text).not.toContain('password authentication failed')
  })

  it('falls back to the blogs index when a post has no title or link', async () => {
    const { blogs } = mockDb({
      students: { data: [], error: null },
      blogs: {
        data: [{ title: null, link: '   ', published_date: '2026-01-01' }],
        error: null,
      },
    })

    const text = await getCachedVisitorChatDataContext()

    expect(blogs.limit).toHaveBeenCalledWith(100)
    expect(text).toContain('Untitled — https://www.mentorbridge.in/blogs')
  })

  it('truncates an oversized snapshot instead of sending the whole table', async () => {
    mockDb({
      students: {
        data: [
          {
            id: 'huge',
            name: 'X'.repeat(400_000),
            role: 'Dev',
            company: 'Co',
            batch: 1,
            summary: 'ok',
            skill_sets: [],
          },
        ],
        error: null,
      },
      blogs: { data: [], error: null },
    })

    const text = await getCachedVisitorChatDataContext()

    expect(text.length).toBeLessThan(400_000)
    expect(text.endsWith(
      '[Snapshot truncated at 380000 characters; suggest /students or /blogs for browsing.]',
    )).toBe(true)
  })
})
