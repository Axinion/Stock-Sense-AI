import { safeUrl } from '../../utils/url'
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

function AssistantBody({ text, showCursor }) {
  return <div className="text-sm leading-relaxed text-white/95">{renderTextLines(text,'assistant','font-semibold text-teal')}{showCursor ? <span aria-hidden>|</span> : null}</div>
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
            showCursor={message.provisional}
          />
        )}

        {!isUser && message.id !== 'welcome' ? <div className="mt-2 text-xs text-muted">
          <p role="status">{message.failed ? 'Unverified partial response' : message.provisional ? 'Provisional stream; awaiting checks' : message.verification?.state === 'failed' ? 'Unsupported claims detected; verify before use' : 'Mechanical checks only; narrative remains unverified'}</p>
          {message.evidence?.length ? <details><summary>Evidence and sources</summary>{message.evidence.map((e) => <p key={e.id}>[{e.id}] {e.name}: {e.value ?? 'unavailable'} {e.unit} · {e.as_of ?? 'unknown time'} · {safeUrl(e.url) ? <a href={safeUrl(e.url)} target="_blank" rel="noopener noreferrer" className="underline">{e.source}</a> : e.source}</p>)}</details> : null}
        </div> : null}
        <div className={`mt-2 text-[10px] text-muted ${isUser ? 'text-right' : ''}`}>
          {timeStr}
        </div>
      </div>
    </div>
  )
}
