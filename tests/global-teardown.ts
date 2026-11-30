import { closeRedis } from "../src/lib/redis"

export default async function globalTeardown() {
  await closeRedis()
}
