import fs from "fs"
import path from "path"

const TARGETS: { file: string; mustNot: string[] }[] = [
  {
    file: "leads/[id]/page.tsx",
    mustNot: ["new Date(task.dueDate).toLocaleDateString()", "new Date(fu.scheduledAt).toLocaleString()"],
  },
  {
    file: "campaigns/page.tsx",
    mustNot: [
      "new Date(campaign.startDate).toLocaleDateString()",
      "new Date(campaign.endDate).toLocaleDateString()",
    ],
  },
  {
    file: "billing/page.tsx",
    mustNot: ["new Date(subscription.currentPeriodEnd).toLocaleDateString()"],
  },
]

const read = (file: string) =>
  fs.readFileSync(path.join(process.cwd(), "src", "app", "(dashboard)", file), "utf8")

describe("date-only fields use a timezone-safe formatter", () => {
  it.each(TARGETS)("$file no longer renders date-only values in local time", (target) => {
    const text = read(target.file)
    for (const pattern of target.mustNot) {
      expect(text).not.toContain(pattern)
    }
  })

  it.each(TARGETS)("$file imports the shared formatter", (target) => {
    expect(read(target.file)).toContain("from \"@/lib/format\"")
  })

  it("still renders true timestamps in local time", () => {
    const leads = read("leads/[id]/page.tsx")
    expect(leads).toContain("new Date(entry.createdAt).toLocaleString()")
  })
})
