"use client"

import { useEffect } from "react"
import { AlertTriangle, RefreshCw } from "lucide-react"

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-50">
        <AlertTriangle className="h-7 w-7 text-red-500" />
      </div>
      <div>
        <h2 className="text-lg font-semibold text-gray-900">This section failed to load</h2>
        <p className="mt-1 max-w-md text-sm text-gray-500">
          Something went wrong while rendering this page. Your data is safe — try again, and if it
          keeps happening check the server logs.
        </p>
        {error.digest && (
          <p className="mt-2 font-mono text-xs text-gray-400">Reference: {error.digest}</p>
        )}
      </div>
      <button
        onClick={() => reset()}
        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
      >
        <RefreshCw className="h-4 w-4" />
        Try again
      </button>
    </div>
  )
}
