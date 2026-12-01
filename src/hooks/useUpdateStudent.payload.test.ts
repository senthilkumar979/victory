import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabaseClient', () => ({
  supabase: { from: vi.fn() },
}))

import { toSupabasePayload, type ProfileUpdatePayload } from '@/hooks/useUpdateStudent'

function payload(overrides: Partial<ProfileUpdatePayload> = {}): ProfileUpdatePayload {
  return {
    name: 'Ada',
    role: 'Engineer',
    email: 'ada@example.com',
    cohortId: 'cohort-9',
    ...overrides,
  }
}

describe('toSupabasePayload', () => {
  it('trims identity fields and stores only M or F for gender', () => {
    const row = toSupabasePayload(
      payload({
        id: '  student-9  ',
        name: '  Ada Lovelace  ',
        role: '  Engineer  ',
        email: '  Ada@Example.com  ',
        picture: '  https://cdn.example/ada.jpg  ',
        company: '   ',
        summary: '  Mentors students.  ',
        mediumUsername: '  @ada  ',
        resumeLink: '   ',
        gender: ' m ',
        cohortId: 'cohort-9',
      }),
    )

    expect(row).toMatchObject({
      id: 'student-9',
      name: 'Ada Lovelace',
      role: 'Engineer',
      email: 'Ada@Example.com',
      picture: 'https://cdn.example/ada.jpg',
      company: null,
      summary: 'Mentors students.',
      medium_username: '@ada',
      resume_link: null,
      gender: 'M',
      cohort_id: 'cohort-9',
      skill_sets: null,
      inspirations: null,
      experience: null,
      mentor_bridge_exp: null,
      social_links: null,
    })
    expect(row).not.toHaveProperty('father_guardian_details')
    expect(row).not.toHaveProperty('mother_details')
  })

  it('drops invalid gender and clears guardian fields only when they are sent', () => {
    const omitted = toSupabasePayload(payload({ gender: 'male' }))
    expect(omitted.gender).toBeNull()
    expect(omitted).not.toHaveProperty('father_guardian_details')
    expect(omitted).not.toHaveProperty('mother_details')

    const cleared = toSupabasePayload(
      payload({
        gender: 'f',
        fatherGuardianDetails: '   ',
        motherDetails: '  Grace Hopper  ',
        socialLinks: {
          linkedIn: '  https://linkedin.com/in/ada  ',
          gitHub: '  https://github.com/ada  ',
          website: '   ',
        },
        skillSets: ['TypeScript'],
        inspirations: [],
      }),
    )

    expect(cleared.gender).toBe('F')
    expect(cleared.father_guardian_details).toBeNull()
    expect(cleared.mother_details).toBe('Grace Hopper')
    expect(cleared.social_links).toEqual({
      linkedIn: 'https://linkedin.com/in/ada',
      gitHub: 'https://github.com/ada',
      website: '',
    })
    expect(cleared.skill_sets).toEqual(['TypeScript'])
    expect(cleared.inspirations).toEqual([])
  })
})
