"use client"

import { useEffect, useState } from "react"

type State = "checking" | "done" | "error"

export default function UnsubscribePage() {
  const [state, setState] = useState<State>("checking")

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token")
    const request = token
      ? fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`, { method: "POST" })
      : Promise.resolve(null)
    request
      .then((res) => setState(res && res.ok ? "done" : "error"))
      .catch(() => setState("error"))
  }, [])

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-16">
      <h1 className="text-2xl font-bold tracking-tight text-gray-900">Unsubscribe</h1>
      {state === "checking" && (
        <p className="mt-4 text-sm text-gray-600" role="status">
          Processing your unsubscribe request…
        </p>
      )}
      {state === "done" && (
        <div className="mt-4">
          <p className="text-sm text-gray-700">
            You have been unsubscribed. You will not receive further emails from this sender.
          </p>
          <p className="mt-3 text-sm text-gray-500">
            This only affects emails sent to your address by the account that sent you this link.
          </p>
        </div>
      )}
      {state === "error" && (
        <div className="mt-4">
          <p className="text-sm text-gray-700">
            This unsubscribe link is invalid or incomplete. Please use the link from the original
            email, or contact the sender directly.
          </p>
        </div>
      )}
    </main>
  )
}
