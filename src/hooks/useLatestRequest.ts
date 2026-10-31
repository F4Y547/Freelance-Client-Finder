"use client"

import { useCallback, useRef } from "react"

export interface TrackedRequest<T = unknown> {
  id: number
  value: T
  isLatest: () => boolean
}

/**
 * Creates a tracker that marks requests in order so a caller can tell whether
 * the result it is holding is still the newest one.
 *
 * This is the pure part; `useLatestRequest` just keeps one tracker per component.
 */
export function createRequestTracker() {
  let latest = 0

  return function track<T>(value?: T): TrackedRequest<T | undefined> {
    latest += 1
    const id = latest
    return { id, value, isLatest: () => latest === id }
  }
}

/**
 * Guards against out-of-order responses.
 *
 * When a filter changes quickly, several requests can be in flight at once and
 * they may resolve in any order. Without this guard a slow earlier request can
 * land last and overwrite the newer, correct result.
 *
 * Usage:
 *   const track = useLatestRequest()
 *   const request = track()
 *   const data = await fetchSomething()
 *   if (request.isLatest()) setState(data)
 */
export function useLatestRequest() {
  const tracker = useRef<ReturnType<typeof createRequestTracker> | null>(null)
  if (tracker.current === null) tracker.current = createRequestTracker()

  return useCallback(<T,>(value?: T) => {
    return (tracker.current as ReturnType<typeof createRequestTracker>)(value)
  }, [])
}
