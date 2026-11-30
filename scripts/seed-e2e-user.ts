import bcrypt from "bcryptjs"
import { db } from "../src/lib/db"

async function main() {
  const email = process.env.E2E_USER_EMAIL
  const password = process.env.E2E_USER_PASSWORD
  if (!email || !password) throw new Error("E2E_USER_EMAIL / E2E_USER_PASSWORD are required")
  const passwordHash = await bcrypt.hash(password, 10)
  const user = await db.user.upsert({
    where: { email },
    update: { passwordHash },
    create: { email, name: "E2E Audit", passwordHash },
  })
  await db.freelancerProfile.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id, displayName: "E2E Audit" },
  })
  console.log(`e2e user ready: ${email}`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
}).finally(async () => {
  await db.$disconnect()
})
