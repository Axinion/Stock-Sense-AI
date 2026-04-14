import { useCallback, useRef, useState } from 'react'
import { useSettingsStore } from '../store/useSettingsStore'
import { useToastStore } from '../store/useToastStore'

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

function parseSseBlocks(buffer, onEvent) {
  const blocks = buffer.split('\n\n')
  const rest = blocks.pop() ?? ''
  for (const block of blocks) {
    for (const rawLine of block.split('\n')) {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) continue
      const jsonStr = line.slice(5).trim()
      if (!jsonStr) continue
      try {
        const data = JSON.parse(jsonStr)
        onEvent(data)
      } catch {
        /* ignore malformed chunk */
      }
    }
  }
  return rest
}

export function useChat(ticker) {
  const [messages, setMessages] = useState([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState(null)
  const inFlightRef = useRef(false)
  const toastError = useToastStore((s) => s.error)

  const clearHistory = useCallback(() => {
    setMessages([])
    setError(null)
  }, [])

  const sendMessage = useCallback(
    async (userMessage) => {
      const text = String(userMessage || '').trim()
      if (!text || inFlightRef.current) return
      inFlightRef.current = true

      const def = useSettingsStore.getState().defaultTicker
      const sym =
        String(ticker || '').trim().toUpperCase() ||
        String(def || 'AAPL').trim().toUpperCase() ||
        'AAPL'
      setError(null)

      const userMsg = {
        id: newId(),
        role: 'user',
        content: text,
        timestamp: Date.now(),
        source: null,
      }
      const placeholder = {
        id: 'streaming',
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        source: null,
      }

      let historyForFetch = []
      setMessages((prev) => {
        historyForFetch = prev
          .filter(
            (m) =>
              m.id !== 'streaming' &&
              (m.role === 'user' || m.role === 'assistant'),
          )
          .slice(-10)
          .map(({ role, content }) => ({ role, content }))
        return [...prev, userMsg, placeholder]
      })

      setIsStreaming(true)

      let streamError = null
      let doneSource = null

      const handleEvent = (data) => {
        if (data.error) {
          streamError = String(data.error)
          return
        }
        if (data.token) {
          const token = String(data.token)
          setMessages((prev) =>
            prev.map((m) =>
              m.id === 'streaming'
                ? { ...m, content: m.content + token }
                : m,
            ),
          )
        }
        if (data.done) {
          if (data.source) doneSource = data.source
        }
      }

      try {
        const ai_provider = useSettingsStore.getState().aiProvider
        const res = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticker: sym,
            message: text,
            history: historyForFetch,
            ai_provider,
          }),
        })

        if (!res.ok) {
          throw new Error(`Request failed (${res.status})`)
        }

        const reader = res.body?.getReader()
        if (!reader) {
          throw new Error('No response stream')
        }

        const decoder = new TextDecoder()
        let buf = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          buf = parseSseBlocks(buf, handleEvent)
        }
        buf = parseSseBlocks(buf + '\n\n', handleEvent)

        if (streamError) {
          setError(streamError)
          toastError('AI service error. Try again.')
          toastError(`Network error: ${streamError}`)
          setMessages((prev) => prev.filter((m) => m.id !== 'streaming'))
        } else {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== 'streaming') return m
              const src =
                doneSource === 'groq' || doneSource === 'ollama'
                  ? doneSource
                  : null
              return {
                ...m,
                id: newId(),
                source: src,
              }
            }),
          )
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Chat request failed'
        setError(msg)
        toastError('AI service error. Try again.')
        toastError(`Network error: ${msg}`)
        setMessages((prev) => prev.filter((m) => m.id !== 'streaming'))
      } finally {
        inFlightRef.current = false
        setIsStreaming(false)
      }
    },
    [ticker, toastError],
  )

  return {
    messages,
    isStreaming,
    error,
    sendMessage,
    clearHistory,
  }
}
