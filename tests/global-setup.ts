import { execFileSync } from "child_process"
import { existsSync, unlinkSync } from "fs"
import { join } from "path"

const testDbPath = join(__dirname, "..", "prisma", "test.db")

export default async function globalSetup() {
  if (existsSync(testDbPath)) unlinkSync(testDbPath)

  const root = join(__dirname, "..")
  execFileSync(process.execPath, [join(root, "node_modules", "prisma", "build", "index.js"), "db", "push", "--skip-generate"], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: "file:./test.db" },
    stdio: "ignore",
  })
}
