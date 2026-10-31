import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { captureRouteError } from "@/lib/sentry"

const numericField = (min: number, max?: number) =>
  z.preprocess(
    (v) => (v === undefined || v === "" ? undefined : v === null ? null : Number(v)),
    max === undefined
      ? z.number().min(min).nullable().optional()
      : z.number().min(min).max(max).nullable().optional()
  )

import { parseStringArray, toNumberOrNull } from "@/lib/format"

// An empty string means "clear this field", not "invalid".
const clearableText = (max: number) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().max(max).nullable().optional())

const profileSchema = z.object({
  displayName: clearableText(100),
  bio: clearableText(1000),
  headline: clearableText(200),
  country: z.string().nullish(),
  timezone: z.string().nullish(),
  language: z.string().nullish(),
  primaryProfession: z.string().nullish(),
  yearsOfExperience: numericField(0, 50),
  hourlyRate: numericField(0),
  currency: z.string().nullish(),
  minProjectValue: numericField(0),
  preferredProjectValue: numericField(0),
  availability: z.enum(["FULL_TIME", "PART_TIME", "FLEXIBLE", "UNAVAILABLE"]).nullish(),
  preferredDuration: z.string().nullish(),
  preferredCompanySize: z.string().nullish(),
  preferredIndustries: z.array(z.string()).nullish(),
  skills: z.array(z.string().min(1).max(100)).max(50).optional(),
})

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
      skills: { include: { skill: true } },
      services: { include: { service: true } },
      portfolios: true,
    },
  })

  if (!profile) return NextResponse.json({ profile: null })

  return NextResponse.json({
    profile: {
      ...profile,
      // Decimal columns serialize as strings; the rest of the API uses numbers.
      hourlyRate: toNumberOrNull(profile.hourlyRate),
      minProjectValue: toNumberOrNull(profile.minProjectValue),
      preferredProjectValue: toNumberOrNull(profile.preferredProjectValue),
      preferredIndustries: parseStringArray(profile.preferredIndustries),
    },
  })
}

export async function PATCH(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const { skills, displayName, ...rest } = profileSchema.parse(body)
    const data = {
      ...rest,
      ...(displayName !== undefined && { displayName }),
    }
    const user = await db.user.findUnique({ where: { id: userId }, select: { name: true } })

    const fields = { ...data } as Record<string, unknown>
    // A brand-new profile cannot be blank; an existing one can have fields cleared.
    if (fields.displayName === null) fields.displayName = user?.name ?? "Freelancer"

    const serializedIndustries = data.preferredIndustries
      ? JSON.stringify(data.preferredIndustries)
      : undefined

    const profile = await db.freelancerProfile.upsert({
      where: { userId },
      update: {
        ...fields,
        preferredIndustries: serializedIndustries,
      },
      create: {
        userId,
        ...fields,
        displayName: (fields.displayName as string) ?? user?.name ?? "Freelancer",
        preferredIndustries: serializedIndustries,
      },
    })

    if (skills) {
      const skillRows = []
      for (const name of skills) {
        const skill = await db.skill.upsert({ where: { name }, update: {}, create: { name } })
        skillRows.push({ skillId: skill.id })
      }
      await db.freelancerProfile.update({
        where: { userId },
        data: { skills: { deleteMany: {}, create: skillRows } },
      })
    }

    return NextResponse.json({ profile })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export const PUT = PATCH
