import { AnimatePresence, motion as M } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChatInput } from '../components/chat/ChatInput'
import { ContextPanel } from '../components/chat/ContextPanel'
import { MessageBubble } from '../components/chat/MessageBubble'
import { useAIStatus } from '../hooks/useAIStatus'
import { useChat } from '../hooks/useChat'
import { useResolvedTicker } from '../hooks/useResolvedTicker'
import { useStockStore } from '../store/useStockStore'

function statusHeaderParts({ activeService, model: _model, loading }) {
  if (loading) {
    return { dot: 'bg-muted', label: 'Checking AI…' }
  }
  if (activeService === 'demo') return { dot: 'bg-teal', label: 'SIMULATED mock' }
  if (activeService === 'groq') {
    return { dot: 'bg-success', label: 'Groq · Llama 3.1' }
  }
  if (activeService === 'ollama') {
    return { dot: 'bg-yellow-400', label: 'Ollama · Mistral 7B' }
  }
  return { dot: 'bg-danger', label: 'AI Offline' }
}

function modelFooterLabel({ activeService, model }) {
  if (activeService === 'groq') return 'Llama 3.1 8B Instant (Groq)'
  if (activeService === 'ollama') return 'Mistral 7B Instruct (Ollama)'
  if (model) return model
  return null
}

/**
 * @param {{ embedded?: boolean }} props
 */
export default function ChatPage({ embedded = false }) {
  const sym = useResolvedTicker()
  const setChatIsStreaming = useStockStore((s) => s.setChatIsStreaming)

  const { messages, isStreaming, error, sendMessage, clearHistory, cancel } = useChat(sym)
  const aiStatus = useAIStatus()

  const [welcomeAt] = useState(() => Date.now())
  const scrollRef = useRef(null)
  const bottomRef = useRef(null)
  const stickBottomRef = useRef(true)

  useEffect(() => {
    setChatIsStreaming(isStreaming)
    return () => setChatIsStreaming(false)
  }, [isStreaming, setChatIsStreaming])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight
    stickBottomRef.current = gap < 100
  }

  useEffect(() => {
    if (!stickBottomRef.current) return
    bottomRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' })
  }, [messages])

  const header = statusHeaderParts(aiStatus)
  const modelFooter = modelFooterLabel(aiStatus)

  return (
    <div
      className={`relative flex h-full min-h-0 flex-col overflow-hidden bg-navy ${embedded ? '' : 'min-h-[calc(100vh-3.5rem)]'}`}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="ambient-orb absolute left-8 top-20 h-44 w-44 rounded-full bg-teal/18" />
        <div
          className="ambient-orb absolute right-10 bottom-16 h-52 w-52 rounded-full bg-violet-400/18"
          style={{ animationDelay: '1.3s' }}
        />
      </div>
      <header className="shrink-0 border-b border-navy-border bg-navy-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-semibold text-white sm:text-lg">
              🤖 AI Research Assistant
            </h1>
            {embedded ? (
              <Link
                to="/chat"
                className="mt-0.5 text-[10px] text-teal underline hover:text-teal-light"
              >
                Open full page →
              </Link>
            ) : null}
          </div>
          <div className="rounded-full border border-teal/40 bg-teal/10 px-3 py-1 font-mono text-xs font-semibold text-teal">
            {sym}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={clearHistory}
              className="rounded-lg border border-navy-border px-3 py-1.5 text-xs text-muted hover:border-teal/40 hover:text-white"
            >
              Clear Chat
            </button>
            <div className="flex items-center gap-2 rounded-full border border-navy-border bg-navy px-3 py-1.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${header.dot}`}
                aria-hidden
              />
              <span className="text-xs text-white">{header.label}</span>
            </div>
          </div>
        </div>
        {!aiStatus.loading && aiStatus.activeService === 'none' ? (
          <div className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            No AI service available. Check your GROQ_API_KEY or start Ollama.
          </div>
        ) : null}
      </header>
      {isStreaming ? (
        <div className="thinking-strip relative z-10 flex items-center gap-2 border-b border-teal/20 px-4 py-1.5 text-xs text-teal">
          <span className="loading-dots text-teal">
            <span />
            <span />
            <span />
          </span>
          <span>Provisional response…</span><button onClick={cancel} className="underline">Cancel response</button>
        </div>
      ) : null}

      {error ? (
        <div className="shrink-0 border-b border-danger/30 bg-danger/10 px-4 py-2 text-sm text-danger">
          {error}
        </div>
      ) : null}

      <div className="relative z-10 flex min-h-0 flex-1 flex-row">
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            ref={scrollRef}
            onScroll={onScroll}
            className="scrollbar-none min-h-0 flex-1 overflow-y-auto px-4 pb-[100px] pt-4"
          >
            {messages.length === 0 ? (
              <M.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-6"
              >
                <MessageBubble
                  message={{
                    id: 'welcome',
                    role: 'assistant',
                    content: `Hi! I'm StockSense AI 👋 I'm analyzing **${sym}** for you. I can inspect available timestamped evidence. Missing data and demo outputs are labeled. What would you like to know?`,
                    timestamp: welcomeAt,
                    source: null,
                  }}
                />
              </M.div>
            ) : null}

            <div className="flex flex-col gap-4">
              <AnimatePresence initial={false} mode="popLayout">
                {messages.map((m) => (
                  <M.div
                    key={m.id}
                    layout
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                  >
                    <MessageBubble message={m} />
                  </M.div>
                ))}
              </AnimatePresence>
            </div>
            <div ref={bottomRef} className="h-px w-full shrink-0" aria-hidden />
          </div>

          <ChatInput
            onSend={sendMessage}
            isStreaming={isStreaming}
            ticker={sym}
          />
        </div>

        <ContextPanel
          ticker={sym}
          modelLabel={modelFooter}
          defaultCollapsed={embedded}
        />
      </div>
    </div>
  )
}
