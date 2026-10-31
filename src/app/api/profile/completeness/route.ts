import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"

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

  const profile = await db.freelancerProfile.findUnique({
    where: { userId },
    include: {
      skills: true,
      services: true,
    },
  })

  if (!profile) {
    return NextResponse.json({ completeness: 0, missing: ["Profile not created"] })
  }

  const fields = [
    { key: "displayName", label: "Display Name", value: profile.displayName },
    { key: "bio", label: "Bio", value: profile.bio },
    { key: "headline", label: "Headline", value: profile.headline },
    { key: "country", label: "Country", value: profile.country },
    { key: "primaryProfession", label: "Primary Profession", value: profile.primaryProfession },
    { key: "yearsOfExperience", label: "Years of Experience", value: profile.yearsOfExperience },
    { key: "hourlyRate", label: "Hourly Rate", value: profile.hourlyRate },
  ]

  const completedFields = fields.filter((f) => f.value !== null && f.value !== undefined && f.value !== "")
  const missingFields = fields.filter((f) => f.value === null || f.value === undefined || f.value === "").map((f) => f.label)

  let score = (completedFields.length / fields.length) * 60

  if (profile.skills.length > 0) score += 20
  else missingFields.push("Skills")

  if (profile.services.length > 0) score += 20
  else missingFields.push("Services")

  return NextResponse.json({
    completeness: Math.round(score),
    missing: missingFields,
    total: fields.length + 2,
    completed: completedFields.length + (profile.skills.length > 0 ? 1 : 0) + (profile.services.length > 0 ? 1 : 0),
  })
}
