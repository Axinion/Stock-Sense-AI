const REC_STYLES = {
  LONG: 'rounded-full border border-success/50 bg-success/20 px-2 py-0.5 text-xs font-semibold text-success',
  SHORT:
    'rounded-full border border-danger/50 bg-danger/20 px-2 py-0.5 text-xs font-semibold text-danger',
  HOLD: 'rounded-full border border-[#F6AD55]/50 bg-[#F6AD55]/20 px-2 py-0.5 text-xs font-semibold text-[#F6AD55]',
  WAIT: 'rounded-full border border-navy-border bg-navy-card px-2 py-0.5 text-xs font-semibold text-muted',
}

function renderBold(text, keyPrefix, lineIdx, strongClassName) {
  const segments = text.split(/(\*\*.+?\*\*)/g)
  return segments.map((seg, si) => {
    const m = /^\*\*(.+?)\*\*$/.exec(seg)
    if (m) {
      return (
        <strong key={`${keyPrefix}-${lineIdx}-s${si}`} className={strongClassName}>
          {m[1]}
        </strong>
      )
    }
    return (
      <span key={`${keyPrefix}-${lineIdx}-s${si}`} className="whitespace-pre-wrap">
        {seg}
      </span>
    )
  })
}

function renderTextLines(chunk, keyPrefix, strongClassName) {
  const lines = chunk.split('\n')
  return lines.map((line, li) => {
    const bullet = /^\s*-\s+/.exec(line)
    const isBullet = !!bullet
    const body = isBullet ? line.replace(/^\s*-\s+/, '') : line
    const inner = renderBold(body, keyPrefix, li, strongClassName)
    if (isBullet) {
      return (
        <div key={`${keyPrefix}-l${li}`} className="flex gap-2 pl-0.5">
          <span
            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal"
            aria-hidden
          />
          <div className="min-w-0 flex-1">{inner}</div>
        </div>
      )
    }
    if (!line.trim() && li < lines.length - 1) {
      return <div key={`${keyPrefix}-l${li}`} className="h-2" />
    }
    return (
      <div key={`${keyPrefix}-l${li}`} className="min-w-0">
        {inner}
      </div>
    )
  })
}

const REC_RE = /\b(LONG|SHORT|HOLD|WAIT)\b/g

function AssistantBody({ text, showCursor }) {
  const parts = []
  let last = 0
  let m
  const re = new RegExp(REC_RE.source, 'g')
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      parts.push({
        type: 'text',
        value: text.slice(last, m.index),
      })
    }
    parts.push({ type: 'rec', value: m[1] })
    last = m.index + m[0].length
  }
  if (last < text.length) {
    parts.push({ type: 'text', value: text.slice(last) })
  }
  if (parts.length === 0) {
    parts.push({ type: 'text', value: text })
  }

  return (
    <div className="text-sm leading-relaxed text-white/95">
      {parts.map((p, i) => {
        if (p.type === 'rec') {
          const cls = REC_STYLES[p.value] || REC_STYLES.WAIT
          return (
            <span key={`rec-${i}`} className={`mx-0.5 inline-block align-baseline ${cls}`}>
              {p.value}
            </span>
          )
        }
        return (
          <span key={`tx-${i}`} className="inline-block max-w-full align-baseline">
            {renderTextLines(p.value, `a-${i}`, 'font-semibold text-teal')}
          </span>
        )
      })}
      {showCursor ? (
        <span className="chat-stream-cursor ml-0.5 inline font-mono text-teal">|</span>
      ) : null}
    </div>
  )
}

/**
 * @param {{ message: { id: string, role: string, content: string, timestamp: number, source: string | null } }} props
 */
export function MessageBubble({ message }) {
  const isUser = message.role === 'user'
  const timeStr = new Date(message.timestamp).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })

  const sourceLabel =
    message.source === 'groq'
      ? 'via Groq'
      : message.source === 'ollama'
        ? 'via Ollama'
        : null

  return (
    <div className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={
          isUser
            ? 'max-w-[75%] rounded-2xl rounded-tr-sm px-4 py-3 text-white shadow-md'
            : `max-w-[85%] rounded-2xl rounded-tl-sm border border-navy-border bg-[#161B22] px-4 py-3 shadow-md ${
                message.id === 'streaming' ? 'chat-thinking-bubble' : ''
              }`
        }
        style={isUser ? { backgroundColor: '#0F3460' } : undefined}
      >
        {!isUser ? (
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-medium uppercase tracking-wide text-teal">
              StockSense AI
            </span>
            {sourceLabel ? (
              <span className="text-[10px] text-muted">{sourceLabel}</span>
            ) : null}
          </div>
        ) : null}

        {isUser ? (
          <div className="text-sm leading-relaxed">
            {renderTextLines(message.content, 'u', 'font-semibold text-white')}
          </div>
        ) : (
          <AssistantBody
            text={message.content}
            showCursor={message.id === 'streaming'}
          />
        )}

        <div className={`mt-2 text-[10px] text-muted ${isUser ? 'text-right' : ''}`}>
          {timeStr}
        </div>
      </div>
    </div>
  )
}
