import { calculateOpportunityScore } from "@/lib/scoring"

const business = {
  id: "biz-1",
  name: "Creative Studio",
  category: "Design Studio",
  website: null,
  phone: "+1-555-0100",
  email: "hello@studio.test",
  rating: 5,
  reviewCount: 50,
  latitude: 23.8,
  longitude: 90.4,
  retrievedAt: new Date(),
  observations: [
    { type: "DESIGN", evidence: "outdated visuals", confidence: 0.9 },
    { type: "SEO", evidence: "no local listings", confidence: 0.9 },
    { type: "TECHNICAL", evidence: "no site", confidence: 0.9 },
  ],
}

const designer = {
  skills: [{ name: "Graphic Design" }],
  services: [{ name: "Logo Design" }],
  targetCategories: JSON.stringify(["Design Studio"]),
  location: { latitude: 23.8, longitude: 90.4, radius: 20 },
}

describe("opportunity scoring", () => {
  it("scores a non-web-development freelancer on their own services", () => {
    const result = calculateOpportunityScore(business, designer)
    expect(result.breakdown.serviceRelevance).toBe(30)
    expect(result.recommendedService).toBe("Logo Design")
    expect(result.score).toBeGreaterThanOrEqual(90)
    expect(result.priority).toBe("HOT")
    expect(result.breakdown.total).toBe(result.score)
  })

  it("matches the real business category, not only the business name", () => {
    const result = calculateOpportunityScore(
      { ...business, name: "Acme", category: "Design Studio" },
      designer
    )
    expect(result.evidence).toContain("Business category matches freelancer targeting preferences")
  })

  it("tolerates malformed targeting preferences", () => {
    const result = calculateOpportunityScore(business, { ...designer, targetCategories: "not json" })
    expect(result.breakdown.serviceRelevance).toBe(15)
    expect(Number.isFinite(result.score)).toBe(true)
  })

  it("uses real website-analysis findings as evidence", () => {
    const result = calculateOpportunityScore(
      {
        ...business,
        observations: [
          ...business.observations,
          {
            type: "WEBSITE_ANALYSIS",
            evidence: JSON.stringify({ score: 35, opportunities: ["No HTTPS", "No mobile viewport"] }),
            confidence: 0.9,
          },
        ],
      },
      designer
    )
    expect(result.evidence.join(" ")).toMatch(/website analysis found/i)
    expect(result.breakdown.websiteSignals).toBe(10)
  })

  it("never recommends a service the freelancer does not offer", () => {
    const result = calculateOpportunityScore({ ...business, category: "Dentist" }, designer)
    expect(result.recommendedService).toBe("Logo Design")
  })
})
