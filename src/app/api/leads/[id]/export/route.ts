import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { safeFilename } from "@/lib/format"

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

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const lead = await db.lead.findUnique({
    where: { id },
    include: {
      business: { include: { category: true } },
      opportunity: true,
      outreach: true,
      tasks: true,
      followUps: true,
    },
  })

  if (!lead || lead.userId !== userId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  let tags: string[] = []
  try { tags = JSON.parse(lead.tags || "[]") } catch {}

  const lines = [
    "LEAD EXPORT",
    "=".repeat(50),
    "",
    `Business: ${lead.business?.name || "N/A"}`,
    `Category: ${lead.business?.category?.name || "N/A"}`,
    `Status: ${lead.status}`,
    `Score: ${lead.opportunity?.score ?? "N/A"}`,
    `Revenue: ${lead.revenue === null || lead.revenue === undefined ? "N/A" : `$${lead.revenue}`}`,
    `Tags: ${tags.length > 0 ? tags.join(", ") : "None"}`,
    "",
    "CONTACT INFO",
    "-".repeat(30),
    `Email: ${lead.business?.email || "N/A"}`,
    `Phone: ${lead.business?.phone || "N/A"}`,
    `Website: ${lead.business?.website || "N/A"}`,
    `Address: ${lead.business?.address || "N/A"}`,
    "",
    "SCORING",
    "-".repeat(30),
    `Recommended Service: ${lead.opportunity?.recommendedService || "N/A"}`,
    `Suggested Pitch: ${lead.opportunity?.suggestedPitch || "N/A"}`,
    "",
    "OUTREACH",
    "-".repeat(30),
    `Total Outreach: ${lead.outreach.length}`,
    `Sent: ${lead.outreach.filter((o) => o.status === "SENT").length}`,
    "",
    "TASKS",
    "-".repeat(30),
    ...lead.tasks.map((t) => `[${t.completed ? "x" : " "}] ${t.title}${t.dueDate ? ` (due: ${new Date(t.dueDate).toLocaleDateString()})` : ""}`),
    lead.tasks.length === 0 ? "No tasks" : "",
    "",
    "NOTES",
    "-".repeat(30),
    lead.notes || "No notes",
    "",
    "=".repeat(50),
    `Exported: ${new Date().toISOString()}`,
  ]

  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain",
      "Content-Disposition": `attachment; filename="lead-${safeFilename(lead.business?.name || "", id)}.txt"`,
    },
  })
}
