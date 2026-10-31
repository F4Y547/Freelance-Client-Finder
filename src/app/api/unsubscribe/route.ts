import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { logAudit } from "@/lib/audit"
import { verifyUnsubscribeToken } from "@/lib/unsubscribe"

async function readToken(request: Request, url: URL): Promise<string | null> {
  const fromQuery = url.searchParams.get("token")
  if (fromQuery) return fromQuery

  // RFC 8058 one-click POSTs application/x-www-form-urlencoded with the
  // token still in the query string, but accept it in the body too.
  const contentType = request.headers.get("content-type") || ""
  if (contentType.includes("application/x-www-form-urlencoded")) {
    try {
      const form = await request.formData()
      return form.get("token")?.toString() ?? null
    } catch {
      return null
    }
  }
  return null
}

/**
 * Public, unauthenticated endpoint referenced by the List-Unsubscribe header.
 * Intentionally idempotent: mail providers retry, and a human clicking twice
 * must not error.
 */
export async function POST(request: Request) {
  const url = new URL(request.url)
  const token = await readToken(request, url)
  const claims = verifyUnsubscribeToken(token)
  if (!claims) {
    return NextResponse.json({ error: "Invalid unsubscribe link" }, { status: 400 })
  }
  const { userId, email } = claims

  // update {} keeps an existing bounce reason; create records a fresh opt-out.
  await db.suppressionList.upsert({
    where: { userId_email: { userId, email } },
    update: {},
    create: { userId, email, reason: "unsubscribe", source: "link" },
  })

  const leads = await db.lead.findMany({
    where: { userId, business: { email } },
    select: { id: true },
  })
  if (leads.length > 0) {
    await db.followUp.updateMany({
      where: { leadId: { in: leads.map((l) => l.id) }, status: "PENDING" },
      data: { status: "CANCELLED" },
    })
  }

  await logAudit(userId, "email.unsubscribed", "suppression", undefined, { email }).catch(
    () => {}
  )

  return NextResponse.json({ ok: true })
}
