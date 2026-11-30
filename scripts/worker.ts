/**
 * Background worker for follow-ups, campaign scheduling, recurring discovery
 * and website analysis. Uses Redis as a shared queue when REDIS_URL is set and
 * falls back to a local polling loop otherwise. Does not require Docker.
 */
import { db } from "../src/lib/db"
import { runAllAutomation, processCampaignSchedules, processRecurringCampaigns } from "../src/lib/automation"
import { runCampaignDiscovery } from "../src/lib/campaign-engine"
import { jobQueueDepth, popJob, promoteDelayedJobs, redisReady, type BackgroundJob } from "../src/lib/redis"
import { analyzeWebsite } from "../src/lib/ai"
import { captureRouteError } from "../src/lib/sentry"

let running = true
process.on("SIGINT", () => { running = false })
process.on("SIGTERM", () => { running = false })

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function handleJob(job: BackgroundJob) {
  switch (job.type) {
    case "campaign:discover": {
      if (job.payload.userId && job.payload.campaignId) {
        const result = await runCampaignDiscovery(job.payload.userId, job.payload.campaignId)
        console.log("[worker] campaign discovery", job.payload.campaignId, result)
      }
      break
    }
    case "campaign:recurring":
      console.log("[worker] recurring scan", await processRecurringCampaigns())
      break
    case "follow-ups:process":
    case "website:analyze": {
      if (job.type === "website:analyze" && job.payload.url) {
        const result = await analyzeWebsite(job.payload.url)
        console.log("[worker] website analysis score", job.payload.url, result.score)
      } else {
        const result = await runAllAutomation()
        console.log("[worker] automation", result)
      }
      break
    }
  }
}

async function main() {
  const distributed = await redisReady()
  console.log(`[worker] started (${distributed ? "Redis queue" : "local polling"})`)

  let lastLocalRun = 0
  while (running) {
    try {
      if (distributed) {
        await promoteDelayedJobs()
        const job = await popJob()
        if (job) {
          await handleJob(job)
          continue
        }
      } else if (Date.now() - lastLocalRun > 30_000) {
        // No Redis: the worker itself is the scheduler and still performs real
        // work (no simulated success).
        await processCampaignSchedules()
        await processRecurringCampaigns()
        const result = await runAllAutomation()
        console.log("[worker] automation", result)
        lastLocalRun = Date.now()
      } else {
        await sleep(1000)
      }
    } catch (error) {
      captureRouteError(error)
      console.error("[worker] job failed", error)
      await sleep(2000)
    }
  }

  if (distributed) console.log("[worker] queue depth at shutdown", await jobQueueDepth())
  await db.$disconnect()
  console.log("[worker] stopped")
}

main().catch((error) => {
  console.error("[worker] fatal", error)
  process.exit(1)
})
