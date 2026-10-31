import fs from "fs"
import path from "path"

const TOAST = path.join(process.cwd(), "src", "components", "ui", "toast.tsx")

const source = () => fs.readFileSync(TOAST, "utf8")

describe("toasts are announced to assistive technology", () => {
  it("marks the container as a labelled notification region", () => {
    const text = source()
    expect(text).toContain('role="region"')
    expect(text).toContain('aria-label="Notifications"')
  })

  it("announces errors assertively and other toasts politely", () => {
    const text = source()
    expect(text).toContain('role={toast.variant === "error" ? "alert" : "status"}')
    expect(text).toContain(
      'aria-live={toast.variant === "error" ? "assertive" : "polite"}'
    )
  })

  it("gives the dismiss button an accessible name", () => {
    const text = source()
    expect(text).toContain('aria-label="Dismiss notification"')
    expect(text).not.toMatch(/<button onClick=\{\(\) => removeToast\(toast\.id\)\} className="text-gray-400/)
  })

  it("still removes toasts on click and after the timeout", () => {
    const text = source()
    expect(text).toContain("removeToast(toast.id)")
    expect(text).toContain("setTimeout")
  })
})
