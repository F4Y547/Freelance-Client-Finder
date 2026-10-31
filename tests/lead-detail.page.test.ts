import fs from "fs"
import path from "path"

const LEAD_PAGE = path.join(process.cwd(), "src", "app", "(dashboard)", "leads", "[id]", "page.tsx")

const source = () => fs.readFileSync(LEAD_PAGE, "utf8")

function handlerBlocks() {
  const text = source()
  const names = [...text.matchAll(/const (handle\w+) = async[\s\S]*?\n  \}/g)]
  return names.map((match) => ({ name: match[1], body: match[0] }))
}

describe("every lead action reports failure", () => {
  const handlers = handlerBlocks()

  it("finds the action handlers", () => {
    expect(handlers.length).toBeGreaterThan(8)
  })

  it.each(handlers.map((h) => [h.name, h.body]))(
    "%s surfaces a server error",
    (_name, body) => {
      expect(body).toMatch(/if \(!res\.ok\)|\} else \{/)
      expect(body).toMatch(/data\?\.error \|\|/)
    }
  )

  it("never claims success without checking the response", () => {
    for (const { name, body } of handlers) {
      const checksResponse = /if \(!res\.ok\)|\} else \{/.test(body)
      expect(`${name}:${checksResponse}`).toBe(`${name}:true`)
    }
  })

  it("rolls back an optimistic status change when the save fails", () => {
    const status = handlers.find((h) => h.name === "handleUpdateStatus")
    expect(status).toBeDefined()
    expect(status!.body).toContain("const previous = status")
    expect(status!.body).toContain("setStatus(previous)")
  })
})
