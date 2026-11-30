import { describe, expect, it } from 'vitest'

import {
  getStudentSelectColumns,
  STUDENT_ADMIN_EXTRA_SELECT,
  STUDENT_PUBLIC_SELECT,
} from './studentSelectColumns'

describe('getStudentSelectColumns', () => {
  it('keeps guardian columns off the default student select', () => {
    const columns = getStudentSelectColumns()

    expect(columns).toBe(STUDENT_PUBLIC_SELECT)
    expect(columns).not.toContain('father_guardian_details')
    expect(columns).not.toContain('mother_details')
  })

  it('appends guardian columns only when the caller asks for admin fields', () => {
    const columns = getStudentSelectColumns(true)

    expect(columns).toBe(
      `${STUDENT_PUBLIC_SELECT}${STUDENT_ADMIN_EXTRA_SELECT}`,
    )
    expect(columns).toContain('father_guardian_details')
    expect(columns).toContain('mother_details')
    expect(getStudentSelectColumns(false)).not.toContain('father_guardian_details')
  })
})
