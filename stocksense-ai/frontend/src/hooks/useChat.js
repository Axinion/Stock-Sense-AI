import { modeHeaders } from '../api/mode'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSettingsStore } from '../store/useSettingsStore'
import { parseSseBlocks } from '../api/sse'

const id = () => crypto.randomUUID()

export function useChat(ticker) {
  const [messages, setMessages] = useState([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState(null)
  const messagesRef = useRef([])
  const active = useRef(null)
  const update = useCallback((fn) => {
    messagesRef.current = fn(messagesRef.current).slice(-200)
    setMessages(messagesRef.current)
  }, [])
  const cancel = useCallback(() => active.current?.abort(), [])
  useEffect(() => () => active.current?.abort(), [ticker])
  const clearHistory = useCallback(() => {
    cancel()
    update(() => [])
    setError(null)
  }, [cancel, update])

  const sendMessage = useCallback(async (message) => {
    const text = String(message || '').trim()
    if (!text || active.current) return
    const controller = new AbortController()
    active.current = controller
    const history = messagesRef.current.filter((m) => m.ticker === ticker && m.complete && ['user','assistant'].includes(m.role))
      .slice(-10).map(({ role, content }) => ({ role, content }))
    const streamId = id()
    const now = Date.now()
    update((prev) => [...prev,
      { id: id(), ticker, role:'user', content:text, timestamp:now, complete:true },
      { id:streamId, ticker, role:'assistant', content:'', timestamp:now, complete:false, provisional:true }])
    setIsStreaming(true)
    setError(null)
    let terminal = false
    let reader
    try {
      const response = await fetch('/api/chat/stream', {
        method:'POST', headers:{...modeHeaders(), 'Content-Type':'application/json'}, signal:controller.signal,
        body:JSON.stringify({ ticker, message:text, history, ai_provider:useSettingsStore.getState().aiProvider }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.message || `Request failed (${response.status})`)
      }
      reader = response.body?.getReader()
      if (!reader) throw new Error('No response stream')
      const handle = (event) => {
        if (terminal) throw new Error('Duplicate event after terminal state')
        if (event.type === 'error') {
          terminal = true
          throw new Error(event.error || 'Provider unavailable')
        }
        if (event.type === 'metadata') update((prev) => prev.map((m) => m.id === streamId ? { ...m, evidence:event.evidence, source:event.source, model:event.model } : m))
        if (event.type === 'delta') update((prev) => prev.map((m) => m.id === streamId ? { ...m, content:m.content + event.token } : m))
        if (event.type === 'completion') {
          terminal = true
          update((prev) => prev.map((m) => m.id === streamId ? { ...m, source:event.source, evidence:event.evidence, verification:event.verification, complete:true, provisional:false } : m))
        }
      }
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer = parseSseBlocks(buffer + decoder.decode(value, { stream:true }), handle)
      }
      buffer = parseSseBlocks(buffer + decoder.decode(), handle)
      if (buffer.trim() || !terminal) throw new Error('Stream ended before completion; partial text is unverified')
    } catch (e) {
      const reason = e.name === 'AbortError' ? 'Cancelled; partial response is unverified' : e.message
      setError(reason)
      update((prev) => prev.map((m) => m.id === streamId ? { ...m, complete:false, provisional:false, failed:true } : m))
    } finally {
      await reader?.cancel().catch(() => {})
      if (active.current === controller) active.current = null
      setIsStreaming(false)
    }
  }, [ticker, update])
  return { messages:messages.filter((m) => m.ticker === ticker), isStreaming, error, sendMessage, clearHistory, cancel }
}
