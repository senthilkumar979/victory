import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import {
  GeminiImageGenerationError,
  generateMeetingCoverImageWithGemini,
} from '@/lib/meetingCoverImageGeneration'

const originalApiKey = process.env.GEMINI_API_KEY

function mockGemini(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }),
  )
}

describe('generateMeetingCoverImageWithGemini errors', () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'unit-test-key'
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    if (originalApiKey === undefined) {
      delete process.env.GEMINI_API_KEY
      return
    }
    process.env.GEMINI_API_KEY = originalApiKey
  })

  it('rewrites quota failures and passes other API errors through', async () => {
    mockGemini(429, { error: { message: 'raw quota leak' } })
    const quotaError = await generateMeetingCoverImageWithGemini({
      prompt: 'cover',
    }).catch((error: unknown) => error)

    expect(quotaError).toBeInstanceOf(GeminiImageGenerationError)
    expect(quotaError).toMatchObject({ kind: 'quota' })
    expect(quotaError).toBeInstanceOf(Error)
    if (quotaError instanceof Error) {
      expect(quotaError.message).toContain('quota limit is 0')
      expect(quotaError.message).not.toContain('raw quota leak')
    }

    mockGemini(400, { error: { message: 'RESOURCE_EXHAUSTED for free_tier' } })
    const billed = await generateMeetingCoverImageWithGemini({
      prompt: 'cover',
    }).catch((error: unknown) => error)
    expect(billed).toMatchObject({ kind: 'quota' })
    if (billed instanceof Error) {
      expect(billed.message).not.toContain('RESOURCE_EXHAUSTED')
    }

    mockGemini(500, { error: { message: 'model overloaded' } })
    await expect(
      generateMeetingCoverImageWithGemini({ prompt: 'cover' }),
    ).rejects.toMatchObject({ kind: 'other', message: 'model overloaded' })

    mockGemini(503, {})
    await expect(
      generateMeetingCoverImageWithGemini({ prompt: 'cover' }),
    ).rejects.toMatchObject({
      kind: 'other',
      message: 'Gemini image request failed (503)',
    })
  })

  it('skips blank image data and falls back when the mime type is not an image', async () => {
    mockGemini(200, {
      candidates: [
        {
          content: {
            parts: [
              { inline_data: { mime_type: 'image/png', data: '   ' } },
              { inlineData: { mimeType: 'text/plain', data: 'xyz' } },
            ],
          },
        },
      ],
    })

    await expect(
      generateMeetingCoverImageWithGemini({ prompt: 'cover' }),
    ).resolves.toEqual({ imageBase64: 'xyz', mimeType: 'image/png' })
  })

  it('reports a missing image with block hints and truncated model text', async () => {
    mockGemini(200, {
      promptFeedback: { blockReason: 'SAFETY' },
      candidates: [
        {
          finishReason: 'SAFETY',
          finishMessage: 'blocked',
          content: { parts: [{ text: 'm'.repeat(600) }] },
        },
      ],
    })

    const error = await generateMeetingCoverImageWithGemini({
      prompt: 'cover',
    }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(GeminiImageGenerationError)
    const message = error instanceof Error ? error.message : ''
    expect(message).toContain('SAFETY · SAFETY · blocked. Model text: ')
    expect(message.split('Model text: ')[1]).toHaveLength(500)
    expect(message).not.toContain('m'.repeat(501))
  })
})
