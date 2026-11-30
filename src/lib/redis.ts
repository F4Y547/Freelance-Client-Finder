import Redis from "ioredis"

/**
 * Redis is optional. When REDIS_URL is set, rate limiting and the background
 * queue are shared across instances; otherwise the app keeps working with its
 * database-backed fallbacks and a single local worker.
 *
 * Each operation opens a short-lived connection and always closes it. That
 * keeps short-lived processes (Jest, one-shot scripts) free of open handles.
 */
function createClient(): Redis | null {
  if (!process.env.REDIS_URL) return null
  try {
    return new Redis(process.env.REDIS_URL, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    })
  } catch {
    return null
  }
}

async function withRedis<T>(fn: (redis: Redis) => Promise<T>): Promise<T | null> {
  const redis = createClient()
  if (!redis) return null
  try {
    await redis.connect()
    return await fn(redis)
  } catch {
    return null
  } finally {
    try { await redis.quit() } catch { redis.disconnect() }
  }
}

export async function redisReady(): Promise<boolean> {
  return (await withRedis(async (redis) => (await redis.ping()) === "PONG")) === true
}

const RATE_LIMIT_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return current
`

/** Atomic distributed counter; returns null when Redis is unavailable. */
export async function redisRateLimit(key: string, limit: number, windowMs: number): Promise<boolean | null> {
  const count = await withRedis(async (redis) =>
    Number(await redis.eval(RATE_LIMIT_LUA, 1, key, String(windowMs)))
  )
  if (count === null) return null
  return count <= limit
}

export interface BackgroundJob {
  type: "follow-ups:process" | "campaign:discover" | "campaign:recurring" | "website:analyze"
  payload: Record<string, string>
  createdAt: string
}

const QUEUE = "cf:jobs"
const DELAYED = "cf:jobs:delayed"

export async function enqueueJob(job: BackgroundJob, delayMs = 0): Promise<boolean> {
  const result = await withRedis(async (redis) => {
    if (delayMs > 0) {
      await redis.zadd(DELAYED, Date.now() + delayMs, JSON.stringify(job))
    } else {
      await redis.lpush(QUEUE, JSON.stringify(job))
    }
    return true
  })
  return result === true
}

const PROMOTE_LUA = `
local items = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, 100)
for _, item in ipairs(items) do
  redis.call('ZREM', KEYS[1], item)
  redis.call('LPUSH', KEYS[2], item)
end
return #items
`

export async function promoteDelayedJobs(): Promise<number> {
  return (await withRedis(async (redis) =>
    Number(await redis.eval(PROMOTE_LUA, 2, DELAYED, QUEUE, String(Date.now())))
  )) ?? 0
}

export async function popJob(): Promise<BackgroundJob | null> {
  const raw = await withRedis(async (redis) => redis.rpop(QUEUE))
  return raw ? (JSON.parse(raw) as BackgroundJob) : null
}

export async function jobQueueDepth(): Promise<number> {
  return (await withRedis(async (redis) => Number(await redis.llen(QUEUE)))) ?? 0
}

/** Kept for callers that need an explicit shutdown; connections are per-call. */
export async function closeRedis(): Promise<void> {
  return
}
