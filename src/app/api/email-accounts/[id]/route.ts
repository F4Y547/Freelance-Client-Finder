import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { emailAccountPublicSelect } from "@/lib/email"
import { captureRouteError } from "@/lib/sentry"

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

const updateAccountSchema = z.object({
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
})

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const account = await db.emailAccount.findUnique({ where: { id } })
  if (!account || account.userId !== userId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  try {
    const body = await req.json()
    const data = updateAccountSchema.safeParse(body)
    if (!data.success) {
      return NextResponse.json({ error: data.error.issues[0].message }, { status: 400 })
    }

    const updated = await db.$transaction(async (tx) => {
      if (data.data.isDefault === true) {
        await tx.emailAccount.updateMany({
          where: { userId, id: { not: id } },
          data: { isDefault: false },
        })
      }

      return tx.emailAccount.update({
        where: { id },
        data: {
          ...(data.data.isDefault !== undefined && { isDefault: data.data.isDefault }),
          ...(data.data.isActive !== undefined && { isActive: data.data.isActive }),
        },
        select: emailAccountPublicSelect,
      })
    })

    return NextResponse.json({ account: updated })
  } catch (error) {
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const account = await db.emailAccount.findUnique({ where: { id } })
  if (!account || account.userId !== userId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  await db.emailAccount.delete({ where: { id } })

  return NextResponse.json({ success: true })
}
