import { generateOutreach } from "@/lib/ai"

const AI_ENV_KEYS = [
  "AI_PROVIDER",
  "AI_MODEL",
  "AI_BASE_URL",
  "AI_API_KEY",
  "DEEPSEEK_API_KEY",
  "OPENAI_API_KEY",
] as const

const originalEnv: Record<string, string | undefined> = {}
for (const key of AI_ENV_KEYS) originalEnv[key] = process.env[key]

const originalFetch = global.fetch

const base = {
  businessName: "Acme Cafe",
  businessCategory: "Cafe",
  businessCity: "Dhaka",
  businessWebsite: "https://acmecafe.example",
  recommendedService: "Local SEO",
  freelancerName: "Sam",
  freelancerHeadline: "Web developer",
  freelancerSkills: ["SEO"],
  freelancerPortfolioUrl: null,
  evidence: ["No website", "Low rating"],
  suggestedPitch: null,
  tone: "professional" as const,
  language: "english",
}

const validReply = {
  subject: "Local SEO ideas for Acme Cafe",
  body: "Hi there, Acme Cafe could rank higher for local searches in Dhaka. I'm Sam, a Web developer, and I can help with that. Would you like a free local SEO audit this week?",
  claims: ["Local search visibility matters for cafes", "No website found in evidence"],
}

function jsonResponse(status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

function modelResponse(content: unknown) {
  return jsonResponse(200, {
    choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }],
  })
}

let fetchMock: jest.Mock

beforeEach(() => {
  process.env.AI_PROVIDER = "deepseek"
  process.env.DEEPSEEK_API_KEY = "sk-test-123"
  delete process.env.AI_MODEL
  delete process.env.AI_BASE_URL
  delete process.env.AI_API_KEY
  delete process.env.OPENAI_API_KEY
  fetchMock = jest.fn(async () => modelResponse(validReply))
  global.fetch = fetchMock as unknown as typeof fetch
})

afterEach(() => {
  for (const key of AI_ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key]
    else process.env[key] = originalEnv[key]
  }
  global.fetch = originalFetch
})

describe("DeepSeek outreach generation", () => {
  it("calls the DeepSeek chat completions API with the configured key", async () => {
    const result = await generateOutreach(base)

    expect(result.source).toBe("ai")
    expect(result.subject).toBe(validReply.subject)
    expect(result.body).toBe(validReply.body)
    expect(result.claims).toEqual(validReply.claims)
    expect(result.language).toBe("english")

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("https://api.deepseek.com/chat/completions")
    expect(init.headers.Authorization).toBe("Bearer sk-test-123")

    const sent = JSON.parse(init.body)
    expect(sent.model).toBe("deepseek-flash")
    expect(sent.response_format).toEqual({ type: "json_object" })
    expect(sent.messages[0].role).toBe("system")
    expect(sent.messages[1].content).toContain("Acme Cafe")
    expect(sent.messages[1].content).toContain("Local SEO")
    expect(init.headers.Authorization).not.toContain(process.env.JWT_SECRET || "!")
  })

  it("honours an explicit model override", async () => {
    process.env.AI_MODEL = "deepseek-v4-flash"
    await generateOutreach(base)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe("deepseek-v4-flash")
  })

  it("auto-detects DeepSeek when only the key is set", async () => {
    delete process.env.AI_PROVIDER
    const result = await generateOutreach(base)
    expect(result.source).toBe("ai")
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.deepseek.com/chat/completions")
  })

  it("stays on the template when AI is switched off", async () => {
    process.env.AI_PROVIDER = "off"
    const result = await generateOutreach(base)
    expect(result.source).toBe("template")
    expect(result.subject).toContain("Acme Cafe")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("stays on the template when no key is configured", async () => {
    delete process.env.DEEPSEEK_API_KEY
    const result = await generateOutreach(base)
    expect(result.source).toBe("template")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("falls back to the template when the API rejects the request", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(401, { error: "invalid api key" }))
    const result = await generateOutreach(base)
    expect(result.source).toBe("template")
    expect(result.subject).toContain("Acme Cafe")
  })

  it("falls back when the reply is not JSON", async () => {
    fetchMock.mockImplementation(async () => modelResponse("Sure — here is a draft email for Acme Cafe."))
    const result = await generateOutreach(base)
    expect(result.source).toBe("template")
  })

  it("falls back when the reply is missing the subject", async () => {
    fetchMock.mockImplementation(async () => modelResponse({ body: validReply.body, claims: validReply.claims }))
    const result = await generateOutreach(base)
    expect(result.source).toBe("template")
  })

  it("falls back when the reply contains template placeholders", async () => {
    fetchMock.mockImplementation(async () =>
      modelResponse({ subject: "Hello {business_name}", body: validReply.body, claims: validReply.claims })
    )
    const result = await generateOutreach(base)
    expect(result.source).toBe("template")
    expect(result.subject).not.toMatch(/\{|\}/)
    expect(result.body).not.toMatch(/\{|\}/)
  })

  it("falls back when the network request fails", async () => {
    fetchMock.mockImplementation(async () => {
      throw new TypeError("fetch failed")
    })
    const result = await generateOutreach(base)
    expect(result.source).toBe("template")
  })

  it("strips markdown fences from the model reply", async () => {
    fetchMock.mockImplementation(async () => modelResponse("```json\n" + JSON.stringify(validReply) + "\n```"))
    const result = await generateOutreach(base)
    expect(result.source).toBe("ai")
    expect(result.subject).toBe(validReply.subject)
  })

  it("keeps the template claims when the model omits them", async () => {
    fetchMock.mockImplementation(async () => modelResponse({ subject: validReply.subject, body: validReply.body }))
    const result = await generateOutreach(base)
    expect(result.source).toBe("ai")
    expect(result.claims[0]).toContain("Service offered: Local SEO")
    expect(result.claims.some((c) => c.startsWith("Evidence:"))).toBe(true)
  })

  it("refuses a non-http provider base URL", async () => {
    process.env.AI_PROVIDER = "custom"
    process.env.AI_BASE_URL = "file:///etc/passwd"
    process.env.AI_API_KEY = "anything"
    process.env.AI_MODEL = "any-model"
    const result = await generateOutreach(base)
    expect(result.source).toBe("template")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("strips markdown emphasis and bracketed signature placeholders", async () => {
    fetchMock.mockImplementation(async () =>
      modelResponse({
        subject: "**Local SEO** for Acme Cafe",
        body: "Hi there,\n\n**Acme Cafe** could rank higher in local search. Would you like a free audit?\n\nBest regards,\n[Your Name]",
        claims: validReply.claims,
      })
    )
    const result = await generateOutreach(base)
    expect(result.source).toBe("ai")
    expect(result.subject).not.toContain("**")
    expect(result.body).not.toContain("**")
    expect(result.body).toContain("Best regards,")
    expect(result.body).toContain("Sam")
    expect(result.body).not.toContain("[Your Name]")
  })

  it("supports any OpenAI-compatible endpoint via AI_PROVIDER=custom", async () => {
    process.env.AI_PROVIDER = "custom"
    process.env.AI_BASE_URL = "https://openrouter.ai/api/v1/"
    process.env.AI_API_KEY = "or-key"
    process.env.AI_MODEL = "qwen2.5:14b"
    delete process.env.DEEPSEEK_API_KEY
    const result = await generateOutreach(base)
    expect(result.source).toBe("ai")
    expect(fetchMock.mock.calls[0][0]).toBe("https://openrouter.ai/api/v1/chat/completions")
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer or-key")
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe("qwen2.5:14b")
  })

  it("stays on the template when a custom provider has no model configured", async () => {
    process.env.AI_PROVIDER = "custom"
    process.env.AI_BASE_URL = "https://openrouter.ai/api/v1"
    process.env.AI_API_KEY = "or-key"
    delete process.env.DEEPSEEK_API_KEY
    const result = await generateOutreach(base)
    expect(result.source).toBe("template")
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
