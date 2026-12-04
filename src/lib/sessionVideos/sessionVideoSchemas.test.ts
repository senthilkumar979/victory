import { describe, expect, it } from 'vitest'

import { SESSION_VIDEO_CATEGORIES } from './sessionVideoCategories'
import { sessionVideoFormSchema } from './sessionVideoSchemas'

const videoId = 'dQw4w9WgXcQ'

function parse(overrides: Record<string, unknown> = {}) {
  return sessionVideoFormSchema.safeParse({
    title: 'Standup',
    youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
    category: SESSION_VIDEO_CATEGORIES.GENERAL_SESSION,
    isFeatured: false,
    ...overrides,
  })
}

function messages(result: ReturnType<typeof parse>): string[] {
  if (result.success) return []
  return result.error.issues.map((issue) => issue.message)
}

describe('sessionVideoFormSchema', () => {
  it('trims the title and accepts mobile, short, and embed URLs', () => {
    const trimmed = parse({ title: '  Standup  ' })
    const mobile = parse({
      youtubeUrl: `  https://m.youtube.com/watch?v=${videoId}  `,
    })
    const shortLink = parse({ youtubeUrl: `https://youtu.be/${videoId}` })
    const shorts = parse({
      youtubeUrl: `https://www.youtube.com/shorts/${videoId}`,
    })
    const embed = parse({
      youtubeUrl: `https://www.youtube.com/embed/${videoId}`,
    })

    expect(trimmed.success).toBe(true)
    if (trimmed.success) expect(trimmed.data.title).toBe('Standup')
    expect(mobile.success).toBe(true)
    expect(shortLink.success).toBe(true)
    expect(shorts.success).toBe(true)
    expect(embed.success).toBe(true)
  })

  it('rejects a foreign host, a short id, and an unknown category', () => {
    expect(
      messages(
        parse({
          youtubeUrl: `https://evil.example/watch?v=${videoId}`,
        }),
      ),
    ).toContain('Enter a valid YouTube video URL')
    expect(messages(parse({ youtubeUrl: 'https://youtu.be/short' }))).toContain(
      'Enter a valid YouTube video URL',
    )
    expect(messages(parse({ youtubeUrl: '   ' }))).toContain('YouTube URL is required')
    expect(messages(parse({ category: 'misc' }))).toContain('Select a category')
    expect(messages(parse({ title: '   ' }))).toContain('Title is required')
  })
})
