import { db } from "./db"
import { accountSmtpSettings, createSmtpTransport, globalSmtpSettings } from "./smtp"
import { unsubscribeUrl } from "./unsubscribe"
import { oauthSmtpSettings } from "./oauth"

export const emailAccountPublicSelect = {
  id: true,
  provider: true,
  email: true,
  isActive: true,
  isDefault: true,
  expiresAt: true,
  createdAt: true,
  // Host/port only: the credential (smtpPassEnc) must never reach a response.
  smtpHost: true,
  smtpPort: true,
} as const

interface SendEmailParams {
  userId: string
  to: string
  subject: string
  body: string
  outreachId: string
  fromEmail: string
  provider: string
}

interface OutreachEventTarget {
  outreachId: string
  leadId: string
  leadUserId: string
  leadStatus: string
  recipientEmail: string | null
}

type DbClient = Pick<typeof db, "lead" | "leadStatusHistory" | "outreach" | "followUp" | "suppressionList">

// Leads only leave these states through an explicit user action (the pipeline
// UI), never through an inbound delivery event. A late or duplicate REPLIED /
// BOUNCED webhook must not downgrade a lead the user already marked Won or
// Do-Not-Contact.
const TERMINAL_LEAD_STATUSES = new Set(["WON", "LOST", "DO_NOT_CONTACT"])

async function setLeadStatus(
  client: DbClient,
  leadId: string,
  fromStatus: string,
  toStatus: string,
  reason: string,
  extra: Record<string, unknown> = {}
) {
  if (fromStatus === toStatus) return
  if (TERMINAL_LEAD_STATUSES.has(fromStatus)) return
  await client.lead.update({ where: { id: leadId }, data: { status: toStatus, ...extra } })
  await client.leadStatusHistory.create({
    data: { leadId, fromStatus, toStatus, reason },
  })
}

export async function applyOutreachEvent(
  eventType: string,
  target: OutreachEventTarget,
  client: DbClient = db
): Promise<void> {
  const normalized = eventType.toUpperCase()

  if (normalized === "DELIVERED") {
    await client.outreach.update({
      where: { id: target.outreachId },
      data: { deliveredAt: new Date() },
    })
  }

  if (normalized === "OPENED" || normalized === "CLICKED") return

  if (normalized === "REPLIED") {
    await client.outreach.update({
      where: { id: target.outreachId },
      data: { repliedAt: new Date() },
    })
    await setLeadStatus(client, target.leadId, target.leadStatus, "REPLIED", "reply received", {
      repliedAt: new Date(),
    })
  }

  if (normalized === "BOUNCED") {
    await client.outreach.update({
      where: { id: target.outreachId },
      data: { bouncedAt: new Date() },
    })

    await setLeadStatus(
      client,
      target.leadId,
      target.leadStatus,
      "DO_NOT_CONTACT",
      "hard bounce"
    )
    await client.followUp.updateMany({
      where: { leadId: target.leadId, status: "PENDING" },
      data: { status: "CANCELLED" },
    })

    const email = target.recipientEmail?.trim().toLowerCase()
    if (!email) return

    // upsert, not find-then-create: concurrent bounce webhooks would otherwise
    // both pass the check and one would fail on the unique constraint.
    await client.suppressionList.upsert({
      where: { userId_email: { userId: target.leadUserId, email } },
      update: {},
      create: { userId: target.leadUserId, email, reason: "hard bounce", source: "webhook" },
    })
  }
}

export interface SendResult {  success: boolean
  messageId?: string
  error?: string
  simulated?: boolean
}

export async function sendEmail(params: SendEmailParams): Promise<SendResult> {
  const { to, subject, body, outreachId, provider, userId, fromEmail } = params

  if (!to) {
    return { success: false, error: "Recipient address is missing" }
  }

  // Every outreach message carries a working one-click unsubscribe: RFC 8058
  // headers for mail providers and a footer link for humans. Composed once so
  // the dry-run preview and the real send agree on what goes out.
  const unsubUrl = unsubscribeUrl(userId, to)
  const text = [
    body.trimEnd(),
    "",
    "---",
    "You are receiving this email because someone reached out to you through ClientFinder.",
    `To stop receiving emails from this sender, unsubscribe: ${unsubUrl}`,
  ].join("\n")

  const account = await db.emailAccount.findFirst({
    where: { userId, isActive: true },
    orderBy: { isDefault: "desc" },
  })
  if (!account) {
    return { success: false, error: "No active email account is connected" }
  }

  const transport = process.env.EMAIL_TRANSPORT
  const accountSmtp = accountSmtpSettings(account)

  if (transport === "dry-run") {
    const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

    await db.outreachEvent.create({
      data: {
        outreachId,
        type: "SIMULATED",
        metadata: JSON.stringify({
          messageId,
          provider,
          transport,
          accountId: account.id,
          subject,
          bodyLength: text.length,
          unsubscribeUrl: unsubUrl,
          simulatedAt: new Date().toISOString(),
        }),
      },
    })

    return { success: true, messageId, simulated: true }
  }

  if (transport && transport !== "smtp") {
    return {
      success: false,
      error: `Unsupported email transport "${transport}". Use "smtp" or "dry-run".`,
    }
  }

  // The mailbox's own SMTP settings win so replies land in the account the
  // user actually connected; otherwise fall back to the shared relay.
  let settings = accountSmtp ?? (account.provider === "GMAIL" || account.provider === "OUTLOOK"
    ? await oauthSmtpSettings(account)
    : null)
  if (!settings) {
    if (!transport) {
      return {
        success: false,
        error: "No email transport is configured (set EMAIL_TRANSPORT and provider credentials)",
      }
    }
    settings = globalSmtpSettings()
    if (!settings) {
      return { success: false, error: "SMTP_HOST is not configured" }
    }
  }

  // Record the send outside the sendMail try/catch: if the mail went out but
  // the event write fails, we must not report FAILED (the caller would resend
  // and the recipient would get a duplicate).
  let info: { messageId?: string }
  try {
    const transporter = await createSmtpTransport(settings)
    info = await transporter.sendMail({
      // The connected per-user account address wins over global defaults so
      // replies reach the account the user actually connected.
      from: fromEmail || account.email || process.env.SMTP_FROM || settings.user || "noreply@example.com",
      to,
      subject,
      text,
      headers: {
        // RFC 8058: providers turn this into a one-click "Unsubscribe" affordance.
        "List-Unsubscribe": `<${unsubUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    })
  } catch (smtpErr) {
    const error = smtpErr instanceof Error ? smtpErr.message : String(smtpErr)
    await db.outreachEvent.create({
      data: { outreachId, type: "FAILED", metadata: JSON.stringify({ error, provider, transport: transport || "account-smtp", to }) },
    }).catch(() => {})
    return { success: false, error }
  }
  try {
    await db.outreachEvent.create({
      data: {
        outreachId,
        type: "SENT",
        metadata: JSON.stringify({ messageId: info.messageId, provider, transport: transport || "account-smtp", accountId: account.id, subject, to, sentAt: new Date().toISOString() }),
      },
    })
  } catch {
    // The mail is already out; a failed bookkeeping write must not turn the
    // result into a failure.
  }
  return { success: true, messageId: info.messageId }
}

export async function sendBatchEmails(
  emails: SendEmailParams[]
): Promise<{ sent: number; failed: number; results: Array<{ outreachId: string; success: boolean; error?: string }> }> {
  let sent = 0
  let failed = 0
  const results = []

  for (const email of emails) {
    try {
      const result = await sendEmail(email)
      if (result.success) sent++
      else failed++
      results.push({ outreachId: email.outreachId, success: result.success, error: result.error })
    } catch (error) {
      failed++
      results.push({
        outreachId: email.outreachId,
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      })
    }
  }

  return { sent, failed, results }
}

function appBaseUrl(): string {
  return (
    process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ).replace(/\/+$/, "")
}

/**
 * Send a transactional system mail (password resets and the like) that is not
 * tied to a connected per-user email account or an outreach row, so it works
 * even when the recipient has never connected an account.
 */
export async function sendSystemEmail(params: {
  to: string
  subject: string
  text: string
}): Promise<SendResult> {
  const { to, subject, text } = params
  if (!to) return { success: false, error: "Recipient address is missing" }

  const transport = process.env.EMAIL_TRANSPORT
  if (!transport || transport === "dry-run") {
    // Never log message bodies in production: system mail includes live
    // password-reset tokens, which would turn a missing transport into an
    // account-takeover token leak in the deployment logs.
    if (process.env.NODE_ENV === "production") {
      if (!transport) {
        return { success: false, error: "No outbound email transport is configured" }
      }
      return { success: true, simulated: true, messageId: `sys_${Date.now()}` }
    }
    // Development only: surface the mail so the flow can be tested locally.
    console.info(`[system-email:${transport || "unset"}] to=${to} subject=${subject}\n${text}`)
    return { success: true, simulated: true, messageId: `sys_${Date.now()}` }
  }

  // Transactional mail goes through the API provider when one is configured —
  // password resets must not depend on a mailbox the user has connected.
  if (transport === "resend") {
    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) {
      return { success: false, error: "RESEND_API_KEY is not configured" }
    }
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || process.env.SMTP_FROM || "ClientFinder <onboarding@resend.dev>",
          to: [to],
          subject,
          text,
        }),
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) {
        const detail = await res.text().catch(() => "")
        return { success: false, error: `Resend returned ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}` }
      }
      const data = (await res.json().catch(() => ({}))) as { id?: string }
      return { success: true, messageId: data.id || `resend_${Date.now()}` }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  if (transport !== "smtp") {
    return {
      success: false,
      error: `Unsupported email transport "${transport}". Use "smtp" or "dry-run".`,
    }
  }

  const host = process.env.SMTP_HOST
  const port = parseInt(process.env.SMTP_PORT || "587", 10)
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS
  if (!host) return { success: false, error: "SMTP_HOST is not configured" }

  try {
    const nodemailer = (await import("nodemailer")).default
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: user && pass ? { user, pass } : undefined,
    })
    const info = await transporter.sendMail({
      from: process.env.SMTP_FROM || user || "noreply@example.com",
      to,
      subject,
      text,
    })
    return { success: true, messageId: info.messageId }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/**
 * Mail the password-reset link issued by issuePasswordResetToken.
 */
export async function sendPasswordResetEmail(params: {
  to: string
  name?: string | null
  token: string
}): Promise<SendResult> {
  const { to, name, token } = params
  const resetUrl = `${appBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`
  return sendSystemEmail({
    to,
    subject: "Reset your ClientFinder password",
    text: [
      `Hi${name ? ` ${name}` : ""},`,
      "",
      "Someone requested a password reset for your ClientFinder account.",
      "Open the link below to choose a new password (valid for 30 minutes):",
      resetUrl,
      "",
      "If you didn't request this, you can safely ignore this email — your password stays unchanged.",
    ].join("\n"),
  })
}
