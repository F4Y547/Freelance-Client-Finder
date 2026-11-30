import { SignJWT } from "jose"
import { db } from "@/lib/db"

const secret = new TextEncoder().encode(process.env.JWT_SECRET || "test-secret-for-route-tests")

export const authState = { token: "" }

export function setToken(token: string) {
  authState.token = token
}

export async function createUser(email: string, name = "Test User") {
  const user = await db.user.create({
    data: { email, name, passwordHash: "hash" },
  })
  await db.freelancerProfile.create({
    data: { userId: user.id, displayName: name },
  })
  return user
}

export async function tokenFor(
  userId: string,
  email: string,
  extra: Record<string, unknown> = {}
) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { tokenVersion: true } })
  return new SignJWT({ id: userId, email, ver: user?.tokenVersion ?? 0, ...extra })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h")
    .sign(secret)
}

export async function authAs(user: { id: string; email: string }) {
  setToken(await tokenFor(user.id, user.email))
  return user
}

export async function resetDb() {
  await db.notification.deleteMany()
  await db.outreachEvent.deleteMany()
  await db.followUp.deleteMany()
  await db.task.deleteMany()
  await db.leadStatusHistory.deleteMany()
  await db.outreach.deleteMany()
  await db.lead.deleteMany()
  await db.campaign.deleteMany()
  await db.opportunity.deleteMany()
  await db.freelancerSkill.deleteMany()
  await db.freelancerService.deleteMany()
  await db.skillService.deleteMany()
  await db.portfolio.deleteMany()
  await db.freelancerProfile.deleteMany()
  await db.savedLocation.deleteMany()
  await db.emailAccount.deleteMany()
  await db.emailTemplate.deleteMany()
  await db.subscription.deleteMany()
  await db.billingPlan.deleteMany()
  await db.suppressionList.deleteMany()
  await db.auditLog.deleteMany()
  await db.paddleWebhookEvent.deleteMany()
  await db.rateLimitCounter.deleteMany()
  await db.usageCounter.deleteMany()
  await db.user.deleteMany()
  await db.businessObservation.deleteMany()
  await db.business.deleteMany()
  await db.businessCategory.deleteMany()
  await db.businessProvider.deleteMany()
  await db.skill.deleteMany()
  await db.service.deleteMany()
}
