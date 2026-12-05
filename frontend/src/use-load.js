import { useEffect, useState } from 'react'
import { request } from './api'

export function useLoad(url, token, onUnauthorized) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    request(url, { token, signal: controller.signal }).then(
      data => {
        if (!controller.signal.aborted) setResult({ url, token, attempt, data })
      },
      error => {
        if (controller.signal.aborted) return
        if (error.status === 401) onUnauthorized?.()
        setResult({ url, token, attempt, error })
      },
    )
    return () => controller.abort()
  }, [url, token, attempt, onUnauthorized])
  const current = result && result.url === url && result.token === token && result.attempt === attempt ? result : null
  return { data: current?.data, error: current?.error, loading: Boolean(url && !current), retry: () => setAttempt(n => n + 1) }
}

