import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { accountSmtpSettings, createSmtpTransport } from "@/lib/smtp"

async function getUserId() {
  const cookieStore = await cookies()
  const token = cookieStore.get("token")?.value
  if (!token) return null
  try {
    return resolveUserIdFromToken(token)
  } catch {
    return null
  }
}

/**
 * Sends a one-off message to the account's own address so the user can see
 * the mailbox working before they trust it with outreach. This deliberately
 * performs a real send regardless of EMAIL_TRANSPORT: the point of the button
 * is to prove the credentials, not to rehearse.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const account = await db.emailAccount.findUnique({ where: { id } })
  if (!account || account.userId !== userId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const settings = accountSmtpSettings(account)
  if (!settings) {
    return NextResponse.json(
      { error: "This mailbox has no SMTP settings connected" },
      { status: 400 }
    )
  }

  try {
    const transport = await createSmtpTransport(settings)
    const info = await transport.sendMail({
      from: account.email,
      to: account.email,
      subject: "ClientFinder SMTP test",
      text: [
        "Your mailbox is connected.",
        "",
        `Account: ${account.email}`,
        `Server: ${settings.host}:${settings.port} (${settings.secure ? "TLS" : "STARTTLS"})`,
        `Time: ${new Date().toISOString()}`,
        "",
        "Outreach will send through this mailbox.",
      ].join("\n"),
    })
    return NextResponse.json({ success: true, messageId: info.messageId })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: `Test send failed: ${message}` }, { status: 422 })
  }
}
