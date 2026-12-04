import { useEffect, useRef, useState } from 'react'

/**
 * Load something once per `key` and track loading / ready / error.
 *
 *   const { status, data, error, reload, update } = useResource('profile-7', () => getProfile(7))
 *
 * Changing `key` loads again. `reload()` retries. `update(next)` replaces the data
 * without another request (e.g. with the response of a save).
 */
export function useResource(key, loader) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const requestId = `${key}#${attempt}`

  // Always call the latest loader without making it an effect dependency.
  const loaderRef = useRef(loader)
  useEffect(() => {
    loaderRef.current = loader
  })

  useEffect(() => {
    let cancelled = false
    loaderRef.current().then(
      (data) => !cancelled && setResult({ requestId, data, error: null }),
      (error) => !cancelled && setResult({ requestId, data: null, error }),
    )
    return () => {
      cancelled = true
    }
  }, [requestId])

  // A result only counts if it belongs to the current request; otherwise we are loading.
  const current = result?.requestId === requestId ? result : null

  return {
    status: current ? (current.error ? 'error' : 'ready') : 'loading',
    data: current?.data ?? null,
    error: current?.error ?? null,
    reload: () => setAttempt((n) => n + 1),
    update: (data) => setResult({ requestId, data, error: null }),
  }
}
