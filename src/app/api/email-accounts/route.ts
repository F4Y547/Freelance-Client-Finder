import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { emailAccountPublicSelect } from "@/lib/email"
import { encryptSecret, verifySmtp } from "@/lib/smtp"
import { captureRouteError } from "@/lib/sentry"
import { assertPublicHost, UnsafeHostError } from "@/lib/net"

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

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const accounts = await db.emailAccount.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: emailAccountPublicSelect,
  })

  return NextResponse.json({ accounts })
}

const providerSchema = z.object({
  provider: z.enum(["GMAIL", "OUTLOOK", "SMTP"]),
})

const smtpSchema = z.object({
  provider: z.literal("SMTP"),
  email: z.string().trim().email().max(254),
  host: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/, "Enter a plain SMTP hostname (no URL)"),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().max(254),
  pass: z.string().min(1).max(512),
})

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()

    const provider = providerSchema.safeParse(body)
    if (!provider.success) {
      return NextResponse.json({ error: "Invalid provider" }, { status: 400 })
    }

    // Gmail/Outlook need an OAuth app registration; SMTP is the implemented path.
    if (provider.data.provider !== "SMTP") {
      return NextResponse.json(
        {
          error:
            "No OAuth integration is implemented, so no mailbox can be connected yet. An authorization code cannot be exchanged without provider credentials.",
        },
        { status: 501 }
      )
    }

    const parsed = smtpSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
    }
    const input = parsed.data
    const email = input.email.toLowerCase()

    const existing = await db.emailAccount.findFirst({ where: { userId, email } })
    if (existing) {
      return NextResponse.json({ error: "That mailbox is already connected" }, { status: 409 })
    }

    // Reject private/link-local hosts before opening any socket: verification
    // must not become an internal port scanner.
    try {
      await assertPublicHost(input.host)
    } catch (error) {
      if (error instanceof UnsafeHostError) {
        return NextResponse.json(
          { error: "SMTP host must be a public hostname or IP address" },
          { status: 422 }
        )
      }
      throw error
    }

    // Connect for real before saving: a wrong host/password would otherwise
    // look connected and fail on the first outreach send.
    const check = await verifySmtp({
      host: input.host,
      port: input.port,
      secure: input.secure,
      user: input.user || undefined,
      pass: input.pass,
    })
    if (!check.ok) {
      // Do not echo the transport's socket error: it leaks internal topology.
      return NextResponse.json(
        { error: "Couldn't reach that SMTP server. Check the host, port and credentials." },
        { status: 422 }
      )
    }

    let created
    try {
      const count = await db.emailAccount.count({ where: { userId } })
      created = await db.emailAccount.create({
        data: {
          userId,
          provider: "SMTP",
          email,
          smtpHost: input.host,
          smtpPort: input.port,
          smtpSecure: input.secure,
          smtpUser: input.user || null,
          smtpPassEnc: encryptSecret(input.pass),
          isDefault: count === 0,
        },
        select: emailAccountPublicSelect,
      })
    } catch {
      return NextResponse.json({ error: "That mailbox is already connected" }, { status: 409 })
    }

    return NextResponse.json({ account: created })
  } catch (error) {
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
