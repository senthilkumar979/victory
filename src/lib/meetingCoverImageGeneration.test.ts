import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { generateMeetingCoverImageWithGemini } from '@/lib/meetingCoverImageGeneration'

const originalApiKey = process.env.GEMINI_API_KEY
const originalModel = process.env.GEMINI_IMAGE_MODEL

function restoreEnv(name: 'GEMINI_API_KEY' | 'GEMINI_IMAGE_MODEL', value?: string) {
  if (value === undefined) {
    delete process.env[name]
    return
  }
  process.env[name] = value
}

function mockGemini(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }),
  )
  return vi.mocked(fetch)
}

describe('generateMeetingCoverImageWithGemini', () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'unit-test-key'
    delete process.env.GEMINI_IMAGE_MODEL
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    restoreEnv('GEMINI_API_KEY', originalApiKey)
    restoreEnv('GEMINI_IMAGE_MODEL', originalModel)
  })

  it('does not call Gemini when the API key is missing or blank', async () => {
    const fetchMock = mockGemini(200, {})
    process.env.GEMINI_API_KEY = '   '

    await expect(
      generateMeetingCoverImageWithGemini({ prompt: 'cover' }),
    ).rejects.toMatchObject({
      name: 'GeminiImageGenerationError',
      kind: 'other',
      message: 'GEMINI_API_KEY is not configured',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends the prompt and logo only when both logo fields are present', async () => {
    const fetchMock = mockGemini(200, {
      candidates: [
        {
          content: {
            parts: [{ inline_data: { mime_type: 'image/webp', data: 'img' } }],
          },
        },
      ],
    })

    await generateMeetingCoverImageWithGemini({
      prompt: 'cover',
      logoBase64: 'logo',
    })
    const partial = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(partial.contents[0].parts).toEqual([{ text: 'cover' }])

    const result = await generateMeetingCoverImageWithGemini({
      prompt: 'cover',
      logoBase64: 'logo',
      logoMimeType: 'image/png',
    })
    const full = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))
    expect(full.contents[0].parts).toEqual([
      { text: 'cover' },
      { inline_data: { mime_type: 'image/png', data: 'logo' } },
    ])
    expect(full.generationConfig).toEqual({
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: { aspectRatio: '16:9', imageSize: '2K' },
    })
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain(
      '/models/gemini-2.5-flash-image:generateContent?key=unit-test-key',
    )
    expect(result).toEqual({ imageBase64: 'img', mimeType: 'image/webp' })
  })

  it('uses a trimmed custom model and ignores a blank override', async () => {
    const fetchMock = mockGemini(200, {
      candidates: [
        {
          content: {
            parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'jpg' } }],
          },
        },
      ],
    })
    process.env.GEMINI_IMAGE_MODEL = '  custom-image-model  '

    const parsed = await generateMeetingCoverImageWithGemini({ prompt: 'cover' })
    expect(parsed).toEqual({ imageBase64: 'jpg', mimeType: 'image/jpeg' })
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      '/models/custom-image-model:generateContent',
    )

    process.env.GEMINI_IMAGE_MODEL = '   '
    await generateMeetingCoverImageWithGemini({ prompt: 'cover' })
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain(
      '/models/gemini-2.5-flash-image:generateContent',
    )
  })
})
