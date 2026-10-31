import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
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

const createTaskSchema = z.object({
  leadId: z.string(),
  title: z.string().min(1),
  description: z.string().optional(),
  dueDate: z.string().datetime().optional(),
})

const updateTaskSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  completed: z.boolean().optional(),
})

export async function GET(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const leadId = searchParams.get("leadId")

  const where: Record<string, unknown> = {}
  if (leadId) {
    const lead = await db.lead.findUnique({ where: { id: leadId } })
    if (!lead || lead.userId !== userId) {
      return NextResponse.json({ tasks: [] })
    }
    where.leadId = leadId
  } else {
    where.lead = { userId }
  }

  // Without a leadId this is an account-wide list; bound it rather than
  // materialising every task with its lead and business.
  const take = leadId ? 200 : 100
  const tasks = await db.task.findMany({
    where,
    include: { lead: { include: { business: true } } },
    orderBy: { createdAt: "desc" },
    take,
  })

  return NextResponse.json({ tasks, truncated: tasks.length === take })
}

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const data = createTaskSchema.parse(body)

    const lead = await db.lead.findUnique({ where: { id: data.leadId } })
    if (!lead || lead.userId !== userId) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 })
    }

    const task = await db.task.create({
      data: {
        leadId: data.leadId,
        title: data.title,
        description: data.description,
        dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      },
      include: { lead: { include: { business: true } } },
    })

    return NextResponse.json({ task }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const { searchParams } = new URL(req.url)
    const taskId = searchParams.get("id")
    if (!taskId) return NextResponse.json({ error: "Task ID required" }, { status: 400 })

    const task = await db.task.findUnique({ where: { id: taskId }, include: { lead: true } })
    if (!task || task.lead?.userId !== userId) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const body = await req.json()
    const data = updateTaskSchema.parse(body)

    const updateData: Record<string, unknown> = {}
    if (data.title !== undefined) updateData.title = data.title
    if (data.description !== undefined) updateData.description = data.description
    if (data.dueDate !== undefined) updateData.dueDate = data.dueDate ? new Date(data.dueDate) : null
    if (data.completed !== undefined) updateData.completed = data.completed

    const updated = await db.task.update({
      where: { id: taskId },
      data: updateData,
      include: { lead: { include: { business: true } } },
    })

    return NextResponse.json({ task: updated })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const taskId = searchParams.get("id")
  if (!taskId) return NextResponse.json({ error: "Task ID required" }, { status: 400 })

  const task = await db.task.findUnique({ where: { id: taskId }, include: { lead: true } })
  if (!task || task.lead?.userId !== userId) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 })
  }

  await db.task.delete({ where: { id: taskId } })

  return NextResponse.json({ success: true })
}
