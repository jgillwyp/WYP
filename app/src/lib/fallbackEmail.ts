// ============================================================================
// fallbackEmail.ts — the email that stands in for a text that fails after
// Twilio accepted it (2026-12-03, migration 110). Server-only (SMTP creds).
//
// Every caller that texts already builds an email to send if texting isn't
// possible. It now builds that email first and hands it to sendByPlan
// (delivery.ts) too. When Twilio accepts the text, sendByPlan stores the
// email in sms_fallback_emails under the Message SID; app/api/sms/status
// sends it if Twilio later reports the text failed or undelivered, and
// deletes it once the text is delivered.
// ============================================================================

import nodemailer from 'nodemailer'

import { EMAIL_FROM_ADDRESS } from './email'

export type FallbackEmail = {
  to: string
  subject: string
  html: string
  text: string
  fromName: string
  replyTo: string | null
  icsContent?: string
}

export async function sendFallbackEmail(email: FallbackEmail): Promise<{ sent: boolean; detail?: string }> {
  const host = process.env.EMAIL_SMTP_HOST
  const port = Number(process.env.EMAIL_SMTP_PORT ?? '465')
  const user = process.env.EMAIL_SMTP_USER
  const pass = process.env.EMAIL_SMTP_PASSWORD
  if (!host || !user || !pass) return { sent: false, detail: 'SMTP not configured' }

  const transporter = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } })
  try {
    await transporter.sendMail({
      from: `"${email.fromName}" <${EMAIL_FROM_ADDRESS}>`,
      to: email.to,
      replyTo: email.replyTo ?? undefined,
      subject: email.subject,
      text: email.text,
      html: email.html,
      attachments: email.icsContent
        ? [
            {
              filename: 'request.ics',
              content: email.icsContent,
              contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
            },
          ]
        : undefined,
    })
    return { sent: true }
  } catch (err) {
    return { sent: false, detail: err instanceof Error ? err.message : String(err) }
  }
}
