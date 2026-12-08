import { ArrowRightIcon } from '@heroicons/react/24/solid'
import { useCallback, useRef, useState } from 'react'

const CHIPS = [
  'Summarize the evidence',
  "What's the outlook?",
  'Explain the RSI',
  'Is this overbought?',
  'Summarize the news sentiment',
]

/**
 * @param {{ onSend: (t: string) => void, isStreaming: boolean, ticker: string }} props
 */
export function ChatInput({ onSend, isStreaming, ticker }) {
  const [value, setValue] = useState('')
  const taRef = useRef(null)

  const sym = String(ticker || 'AAPL').toUpperCase()

  const resize = useCallback(() => {
    const el = taRef.current
    if (!el) return
    el.style.height = 'auto'
    const lh = 22
    const maxH = lh * 4 + 12
    el.style.height = `${Math.min(el.scrollHeight, maxH)}px`
  }, [])

  const submit = () => {
    const t = value.trim()
    if (!t || isStreaming) return
    onSend(t)
    setValue('')
    requestAnimationFrame(() => {
      if (taRef.current) {
        taRef.current.style.height = 'auto'
      }
    })
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  const len = value.length

  return (
    <div className="border-t border-navy-border bg-navy-card/95 px-3 pb-4 pt-3 backdrop-blur-sm">
      <div className="scrollbar-none mb-2 flex gap-2 overflow-x-auto pb-1">
        {CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            disabled={isStreaming}
            onClick={() => setValue(c)}
            className="shrink-0 rounded-full border border-navy-border bg-navy px-3 py-1 text-xs text-muted transition-colors hover:border-teal/50 hover:text-white disabled:opacity-40"
          >
            {c}
          </button>
        ))}
      </div>

      <div className="flex items-end gap-2">
        <div className="relative min-w-0 flex-1">
          <textarea
            ref={taRef}
            rows={1}
            maxLength={4000}
            value={value}
            disabled={isStreaming}
            onChange={(e) => {
              setValue(e.target.value)
              requestAnimationFrame(resize)
            }}
            onKeyDown={onKeyDown}
            placeholder={`Ask about ${sym}... (e.g. 'Summarize the evidence')`}
            className="max-h-[120px] min-h-[40px] w-full resize-none rounded-xl border border-navy-border bg-navy px-3 py-2.5 text-sm text-white placeholder:text-muted outline-none ring-teal focus:border-teal focus:ring-2 focus:ring-teal/30 disabled:opacity-50"
            aria-label="Chat message"
          />
          {len > 200 ? (
            <div
              className={`pointer-events-none absolute bottom-2 right-2 text-[10px] ${
                len > 500 ? 'font-semibold text-danger' : 'text-muted'
              }`}
            >
              {len}
              {len > 500 ? ' — shorten message' : ''}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          disabled={isStreaming || !value.trim()}
          onClick={submit}
          className="interactive-button flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal text-navy transition-opacity hover:bg-teal-light disabled:opacity-40"
          aria-label="Send message"
        >
          {isStreaming ? (
            <span className="loading-dots text-navy">
              <span />
              <span />
              <span />
            </span>
          ) : (
            <ArrowRightIcon className="h-5 w-5" />
          )}
        </button>
      </div>
    </div>
  )
}
