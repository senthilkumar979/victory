import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { resendState, renderPdfMock } = vi.hoisted(() => ({
  resendState: {
    client: {
      emails: { send: vi.fn() },
    } as { emails: { send: ReturnType<typeof vi.fn> } } | null,
  },
  renderPdfMock: vi.fn(),
}))

vi.mock('server-only', () => ({}))

vi.mock('@/lib/resend', () => ({
  get resend() {
    return resendState.client
  },
}))

vi.mock('@/lib/renderAwardWinnerPdf', () => ({
  renderAwardWinnerPdfBuffer: (...args: unknown[]) => renderPdfMock(...args),
}))

import { RESEND_TEMPLATE_IDS } from '@/constants/ThirdPartyConstants'

import { POST } from './route'

function makeRequest(body: unknown) {
  return new NextRequest('http://localhost/api/email/send-award-winner', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const validBody = {
  recipientEmail: 'winner@example.com',
  awardWinnerDisplayName: 'Ada Lovelace',
  awardCategoryName: 'Excellence',
}

describe('POST /api/email/send-award-winner', () => {
  const originalTemplateId = RESEND_TEMPLATE_IDS.AWARD_WINNER
  const pdf = Buffer.from('pdf')

  beforeEach(() => {
    vi.clearAllMocks()
    RESEND_TEMPLATE_IDS.AWARD_WINNER = originalTemplateId
    resendState.client = { emails: { send: vi.fn() } }
    renderPdfMock.mockResolvedValue(pdf)
    resendState.client.emails.send.mockResolvedValue({
      data: { id: 'email_1' },
      error: null,
    })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    RESEND_TEMPLATE_IDS.AWARD_WINNER = originalTemplateId
    vi.restoreAllMocks()
  })

  it('returns 500 before rendering a certificate when mail is not configured', async () => {
    resendState.client = null
    const noResend = await POST(makeRequest(validBody))
    expect(noResend.status).toBe(500)
    await expect(noResend.json()).resolves.toEqual({
      error: 'Email service not configured',
    })

    resendState.client = { emails: { send: vi.fn() } }
    RESEND_TEMPLATE_IDS.AWARD_WINNER = '   '
    const noTemplate = await POST(makeRequest(validBody))
    expect(noTemplate.status).toBe(500)
    await expect(noTemplate.json()).resolves.toEqual({
      error: 'Award winner template not configured',
    })
    expect(renderPdfMock).not.toHaveBeenCalled()
  })

  it('rejects invalid JSON and invalid award payloads before sending', async () => {
    const invalidJson = await POST(makeRequest('{'))
    expect(invalidJson.status).toBe(400)
    await expect(invalidJson.json()).resolves.toEqual({ error: 'Invalid JSON body' })

    const invalid = await POST(
      makeRequest({ recipientEmail: 'not-an-email', awardCategoryName: '' }),
    )
    expect(invalid.status).toBe(400)
    await expect(invalid.json()).resolves.toMatchObject({ error: 'Invalid request' })
    expect(renderPdfMock).not.toHaveBeenCalled()
  })

  it('hides certificate render failures and does not send mail', async () => {
    renderPdfMock.mockRejectedValueOnce(new Error('font secret missing'))

    const response = await POST(makeRequest(validBody))
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body).toEqual({ error: 'Failed to generate award certificate PDF' })
    expect(JSON.stringify(body)).not.toContain('font secret missing')
    expect(resendState.client?.emails.send).not.toHaveBeenCalled()
  })

  it('uses the email local-part when the display name is blank', async () => {
    resendState.client?.emails.send.mockResolvedValueOnce({
      error: { name: 'rate_limit' },
    })

    const response = await POST(
      makeRequest({
        recipientEmail: 'winner@example.com',
        awardWinnerDisplayName: '   ',
        awardCategoryName: 'Excellence',
      }),
    )

    expect(renderPdfMock).toHaveBeenCalledWith({
      recipientName: 'winner',
      awardCategoryName: 'Excellence',
    })
    expect(response.status).toBe(502)
    await expect(response.json()).resolves.toEqual({ error: 'Failed to send email' })
  })

  it('sends the certificate with the award template and maps provider errors', async () => {
    const ok = await POST(makeRequest(validBody))
    expect(ok.status).toBe(200)
    await expect(ok.json()).resolves.toEqual({ id: 'email_1' })
    expect(renderPdfMock).toHaveBeenCalledWith({
      recipientName: 'Ada Lovelace',
      awardCategoryName: 'Excellence',
    })
    expect(resendState.client?.emails.send).toHaveBeenCalledWith({
      from: 'mail@mentorbridge.in',
      to: 'winner@example.com',
      cc: 'mentorbridge-2026-offline@googlegroups.com',
      template: {
        id: originalTemplateId,
        variables: {
          award_winner: 'Ada Lovelace',
          award_name: 'Excellence',
        },
      },
      attachments: [
        {
          filename: 'MentorBridge-award-certificate.pdf',
          content: pdf,
        },
      ],
    })

    resendState.client?.emails.send.mockResolvedValueOnce({
      error: { message: 'quota exceeded', name: 'rate_limit' },
    })
    const limited = await POST(makeRequest(validBody))
    expect(limited.status).toBe(502)
    await expect(limited.json()).resolves.toEqual({ error: 'quota exceeded' })

    resendState.client?.emails.send.mockRejectedValueOnce(new Error('network secret'))
    const boom = await POST(makeRequest(validBody))
    const boomBody = await boom.json()
    expect(boom.status).toBe(500)
    expect(boomBody).toEqual({ error: 'Unexpected error while sending email' })
    expect(JSON.stringify(boomBody)).not.toContain('network secret')
  })
})
