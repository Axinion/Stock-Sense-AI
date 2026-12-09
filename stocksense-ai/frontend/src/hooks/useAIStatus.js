import { modeHeaders } from '../api/mode'
import { useSettingsStore } from '../store/useSettingsStore'
import { useEffect, useState } from 'react'

const defaultState = {
  groqAvailable: false,
  ollamaAvailable: false,
  activeService: 'none',
  model: null,
  loading: true,
}

export function useAIStatus() {
  const aiProvider = useSettingsStore((s) => s.aiProvider)
  const [state, setState] = useState(defaultState)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    const fetchStatus = async () => {
      try {
        const r = await fetch('/api/chat/status', { headers: modeHeaders(), signal: controller.signal })
        if (!r.ok) throw new Error(String(r.status))
        const d = await r.json()
        if (cancelled) return
        setState({
          groqAvailable: !!d.groq,
          ollamaAvailable: !!d.ollama,
          activeService: d.active_service === 'demo' ? 'demo' : aiProvider === 'groq' ? (d.groq ? 'groq' : 'none') : d.active_service || 'none',
          model: aiProvider === 'groq' && d.active_service !== 'demo' ? d.groq_model ?? null : d.model ?? null,
          loading: false,
        })
      } catch {
        if (!cancelled) {
          setState((s) => ({
            ...s,
            loading: false,
          }))
        }
      }
    }

    fetchStatus()
    const id = window.setInterval(fetchStatus, 30_000)
    return () => {
      cancelled = true
      controller.abort()
      window.clearInterval(id)
    }
  }, [aiProvider])

  return state
}
