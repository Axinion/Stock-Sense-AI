import { useEffect, useState } from 'react'
import { apiJson } from '../api/client'

export function useRuntimeConfig() {
  const [config, setConfig] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    apiJson('/api/config', { signal: controller.signal }).then(setConfig).catch(() => {})
    return () => controller.abort()
  }, [])
  return config
}
