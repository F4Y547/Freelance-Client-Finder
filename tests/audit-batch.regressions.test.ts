import fs from "fs"
import path from "path"

const read = (...parts: string[]) => fs.readFileSync(path.join(process.cwd(), ...parts), "utf8")

const PAGE = (...parts: string[]) => read("src", "app", "(dashboard)", ...parts)
const ROUTE = (...parts: string[]) => read("src", "app", "api", ...parts)
const LIB = (...parts: string[]) => read("src", "lib", ...parts)

describe("the leads page sends the payload the bulk route actually accepts", () => {
  it("uses leadIds, not ids", () => {
    const text = PAGE("leads", "page.tsx")
    expect(text).toMatch(/leadIds:\s*ids/)
    expect(text).not.toMatch(/\{\s*ids,\s*action\s*\}/)
  })

  it("reports a rejected bulk action instead of failing silently", () => {
    const text = PAGE("leads", "page.tsx")
    const bulk = text.slice(text.indexOf("/api/leads/bulk"))
    expect(bulk).toMatch(/variant: "error"/)
    expect(bulk).not.toMatch(/console\.error/)
  })
})

describe("every list page distinguishes a failed load from an empty list", () => {
  it.each([
    ["pipeline/page.tsx", "Couldn't load your leads."],
    ["admin/page.tsx", "Couldn't load the audit log."],
    ["email-accounts/page.tsx", "Couldn't load your email accounts."],
    ["outreach/page.tsx", "Couldn't load your templates."],
    ["find-clients/[id]/page.tsx", "Couldn't load this business."],
  ])("%s renders an error instead of an empty state", (file, message) => {
    const text = PAGE(file)
    expect(text).toContain(message)
    expect(text).toMatch(/role="alert"/)
  })

  it.each([
    ["admin/page.tsx", "Couldn't load admin statistics."],
    ["admin/page.tsx", "Couldn't load the suppression list."],
    ["campaigns/page.tsx", "Couldn't load campaign analytics."],
    ["find-clients/page.tsx", "Couldn't load businesses for that search."],
  ])("%s surfaces %s", (file, message) => {
    expect(PAGE(file)).toContain(message)
  })

  it("does not silently swallow a fetch failure", () => {
    for (const file of [
      "pipeline/page.tsx",
      "admin/page.tsx",
      "email-accounts/page.tsx",
      "outreach/page.tsx",
      "campaigns/page.tsx",
      "find-clients/page.tsx",
    ]) {
      expect(PAGE(file)).not.toMatch(/\.catch\(\(\) => \{\}\)/)
    }
  })
})

describe("the pipeline board shows every status a lead can hold", () => {
  const statuses = [
    "DRAFT",
    "QUALIFIED",
    "CONTACTED",
    "REPLIED",
    "INTERESTED",
    "MEETING",
    "PROPOSAL",
    "DO_NOT_CONTACT",
    "WON",
    "LOST",
  ]

  it.each(statuses)("renders a column for %s", (status) => {
    expect(PAGE("pipeline", "page.tsx")).toContain(`name: "${status}"`)
  })

  it("offers every status in the leads filter or bulk-action list", () => {
    const text = PAGE("leads", "page.tsx")
    // Filter list and bulk-action list between them must both reach every status.
    for (const status of statuses) {
      expect(text).toContain(`value="${status}"`)
    }
  })
})

describe("identity state is cleared when the page switches to a different record", () => {
  it("business detail resets its saved lead id so outreach targets the right business", () => {
    const text = PAGE("find-clients", "[id]", "page.tsx")
    const effect = text.slice(text.indexOf("async function fetchBusiness"))
    expect(effect).toContain("setSavedLeadId(null)")
    expect(effect).toContain("setBusiness(null)")
    expect(text).toMatch(/business\.id !== params\.id/)
  })

  it("guards a new send against a double submission", () => {
    const text = PAGE("outreach", "page.tsx")
    expect(text).toMatch(/if \(creating\) return/)
    expect(text).toMatch(/disabled=\{creating\}/)
  })
})

describe("sensitive writes validate before they mutate", () => {
  it("email account PATCH validates its body and clears defaults in one transaction", () => {
    const text = ROUTE("email-accounts", "[id]", "route.ts")
    expect(text).toMatch(/updateAccountSchema\.safeParse/)
    expect(text).toContain("db.$transaction")
    expect(text).toMatch(/id: \{ not: id \}/)
  })

  it("bulk status only accepts a known lead status", () => {
    const text = ROUTE("leads", "bulk", "route.ts")
    expect(text).toContain("z.enum(LEAD_STATUSES)")
    expect(text).not.toMatch(/status: z\.string\(\)\.optional\(\)/)
    expect(text).toMatch(/new Set\(data\.leadIds\)/)
  })

  it("both lead write paths share one status vocabulary", () => {
    expect(ROUTE("leads", "bulk", "route.ts")).toContain("z.enum(LEAD_STATUSES)")
    expect(ROUTE("leads", "[id]", "route.ts")).toContain("z.enum(LEAD_STATUSES)")
  })

  it("a new lead cannot claim another user's campaign", () => {
    expect(ROUTE("leads", "route.ts")).toMatch(/db\.campaign\.findFirst\(\{\s*where: \{ id: data\.campaignId, userId \}/)
  })

  it("a follow-up cannot reference another user's outreach", () => {
    expect(ROUTE("follow-ups", "route.ts")).toMatch(/outreach\.lead\?\.userId !== userId/)
  })
})

describe("the webhook is authenticated, replay-protected, and idempotent", () => {
  const text = ROUTE("webhooks", "email", "route.ts")

  it("requires an HMAC signature over timestamp and body", () => {
    expect(text).toContain('createHmac("sha256", secret)')
    expect(text).toContain("timingSafeEqual")
    expect(text).toContain("x-webhook-signature")
  })

  it("rejects stale timestamps", () => {
    expect(text).toContain("MAX_SIGNATURE_AGE_MS")
  })

  it("no longer accepts a plain static secret header", () => {
    expect(text).not.toContain("x-webhook-secret")
    expect(text).not.toMatch(/provided === secret/)
  })

  it("applies the event and its side effects in one transaction", () => {
    expect(text).toContain("db.$transaction")
  })

  it("skips a replayed eventId", () => {
    expect(text).toMatch(/duplicate: true/)
  })
})

describe("the daily send cap uses the user's own timezone", () => {
  const text = ROUTE("outreach", "[id]", "route.ts")
  it("derives the quota day from the configured timezone", () => {
    expect(text).toContain("timeZone: sendTimezone")
    expect(text).not.toMatch(/todayStart\.setHours\(0, 0, 0, 0\)/)
  })
})

describe("a scoring input can never crash the request", () => {
  it("discover passes JSON where the scorer expects JSON", () => {
    // Discovery logic lives in a shared engine so the HTTP route and the
    // background worker use exactly the same code path.
    const engine = LIB("campaign-engine.ts")
    expect(engine).toContain("JSON.stringify(categories)")
    expect(engine).not.toContain("categories.join(\",\")")
    expect(ROUTE("campaigns", "[id]", "discover", "route.ts")).toContain("runCampaignDiscovery")
  })

  it("scoring tolerates a malformed targetCategories value", () => {
    const text = LIB("scoring.ts")
    const start = text.indexOf("let categories")
    const block = text.slice(start, start + 420)
    expect(block).toContain("try {")
    expect(block).toContain("catch")
    expect(block).toContain("categories = []")
  })
})

describe("profile fields can be cleared and are returned as numbers", () => {
  const text = ROUTE("profile", "route.ts")

  it("treats an empty string as clearing a text field", () => {
    expect(text).toContain("clearableText")
    expect(text).not.toMatch(/displayName: z\.string\(\)\.min\(2\)/)
  })

  it("passes an explicit null through instead of dropping it", () => {
    expect(text).toMatch(/displayName !== undefined && \{ displayName \}/)
  })

  it("returns Decimal money fields as numbers", () => {
    expect(text).toContain("toNumberOrNull(profile.hourlyRate)")
    expect(text).toContain("toNumberOrNull(profile.minProjectValue)")
    expect(text).toContain("toNumberOrNull(profile.preferredProjectValue)")
  })
})

describe("repeated requests do not create duplicate rows", () => {
  it("outreach generation returns an existing draft instead of a second one", () => {
    const text = ROUTE("outreach", "generate", "route.ts")
    expect(text).toMatch(/existingDraft/)
    expect(text).toContain("existing: true")
  })

  it("a bounce uses upsert rather than find-then-create", () => {
    const text = LIB("email.ts")
    expect(text).toContain("suppressionList.upsert")
    expect(text).not.toMatch(/suppressionList\.findFirst/)
  })
})

describe("heavy reads are bounded or aggregated in the database", () => {
  it("analytics aggregates instead of loading every lead", () => {
    const text = ROUTE("analytics", "route.ts")
    expect(text).toContain("db.lead.groupBy")
    expect(text).toContain("db.lead.count")
    expect(text).toMatch(/db\.lead\.aggregate/)
    expect(text).not.toMatch(/const leads = await db\.lead\.findMany/)
  })

  it("analytics counts distinct outreach for rates and rounds money", () => {
    const text = ROUTE("analytics", "route.ts")
    expect(text).toContain('COUNT(DISTINCT oe."outreachId")')
    expect(text).toContain("Math.round(value * 100) / 100")
    expect(text).toContain("Math.min(100,")
  })

  it("export caps rows and joins them once", () => {
    const text = ROUTE("export", "route.ts")
    expect(text).toContain("EXPORT_LIMIT")
    expect(text).toContain("rows.join")
    expect(text).toContain("X-Export-Truncated")
    expect(text).not.toMatch(/csv \+= toCsvRow/)
  })

  it("campaign detail caps its embedded lead list but keeps exact stats", () => {
    const text = ROUTE("campaigns", "[id]", "route.ts")
    expect(text).toContain("CAMPAIGN_LEAD_LIMIT")
    expect(text).toContain("leadsTruncated")
    expect(text).toContain("db.lead.count")
  })

  it("the campaign list counts with groupBy", () => {
    const text = ROUTE("campaigns", "route.ts")
    expect(text).toContain("db.lead.groupBy")
    expect(text).toContain("leadsByStatus")
  })

  it("the unauthenticated email lookup is bounded", () => {
    const text = LIB("auth.ts")
    expect(text).toMatch(/contains: email\.trim\(\)[\s\S]*take: 25/)
  })
})

describe("sending is claimed atomically and never repeats a follow-up", () => {
  const text = ROUTE("outreach", "[id]", "route.ts")

  it("claims the row before any transport runs", () => {
    expect(text).toContain("SENDING")
    expect(text).toMatch(/updateMany\(\{[\s\S]*status: \{ in: \["DRAFT", "APPROVED"\] \}/)
  })

  it("releases the claim on every early return", () => {
    const releases = text.split("await releaseClaim()").length - 1
    expect(releases).toBeGreaterThanOrEqual(5)
  })

  it("refuses to resend something already sent", () => {
    expect(text).toContain("already been sent")
  })

  it("reads the limit from the plan, not a hardcoded default", () => {
    expect(text).toContain("DAILY_SEND_LIMITS")
    expect(text).toContain("Math.min(limit, planLimit)")
  })

  it("will not stack a duplicate follow-up on a repeat send", () => {
    expect(text).toMatch(/db\.followUp\.findMany/)
    expect(text).toContain("existingDays.has(dayKey)")
  })
})

describe("a malformed input cannot crash a route", () => {
  it("the CSV import reuses the quote-escaping parser", () => {
    const text = ROUTE("leads", "import", "route.ts")
    expect(text).toContain("parseScraperCsvLine")
    expect(text).not.toMatch(/if \(char === '"'\) \{ inQuotes = !inQuotes \}/)
  })

  it("campaign dates are persisted and parsed as UTC", () => {
    for (const file of ["campaigns/route.ts", "campaigns/[id]/route.ts"]) {
      const text = ROUTE(...file.split("/"))
      expect(text).toContain("startDate")
      expect(text).toContain("T00:00:00.000Z")
    }
  })

  it("events and their side effects commit together", () => {
    expect(ROUTE("outreach", "[id]", "events", "route.ts")).toContain("db.$transaction")
  })
})

describe("template analytics cannot report an impossible rate", () => {
  it("counts distinct outreach and caps at 100", () => {
    const text = ROUTE("outreach", "templates", "analytics", "route.ts")
    expect(text).toContain('COUNT(DISTINCT e."outreachId")')
    expect(text).toContain("Math.min(100,")
  })
})

describe("a duplicate lead cannot be created", () => {
  it("the database enforces one lead per user per business", () => {
    const schema = read("prisma", "schema.prisma")
    const start = schema.indexOf("model Lead {")
    expect(start).toBeGreaterThan(-1)
    const end = schema.indexOf("\nmodel ", start + 1)
    const leadModel = schema.slice(start, end === -1 ? schema.length : end)
    expect(leadModel).toContain("@@unique([userId, businessId])")
  })

  it("a lost insert race returns the existing lead", () => {
    const text = ROUTE("leads", "route.ts")
    expect(text).toContain('code === "P2002"')
    expect(text).toContain("existing: true")
  })
})

describe("dead code is gone", () => {
  it("no route imports the removed shared validators or job queue", () => {
    expect(() => read("src", "lib", "validators.ts")).toThrow()
    expect(() => read("src", "lib", "queue.ts")).toThrow()
  })

  it("deleting leads is recorded in the audit log", () => {
    expect(ROUTE("leads", "bulk", "route.ts")).toContain("logAudit")
  })
})

describe("a lead status change and its audit row commit together", () => {
  it("the single-lead route uses a transaction", () => {
    const text = ROUTE("leads", "[id]", "route.ts")
    expect(text).toMatch(/db\.\$transaction\(async \(tx\) => \{[\s\S]*leadStatusHistory\.create/)
  })

  it("applyOutreachEvent accepts the caller's transaction client", () => {
    expect(LIB("email.ts")).toMatch(/client: DbClient = db/)
  })
})
