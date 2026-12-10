import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, renderHook, act } from '@testing-library/react'
import { parseSseBlocks } from '../src/api/sse'
import { safeUrl } from '../src/utils/url'
import { useChat } from '../src/hooks/useChat'
import { PredictionBadge } from '../src/components/prediction/PredictionBadge'
import { SentimentPanel } from '../src/components/sentiment/SentimentPanel'
import { ArticleCard } from '../src/components/sentiment/ArticleCard'
import { MessageBubble } from '../src/components/chat/MessageBubble'
import TradeForm from '../src/components/journal/TradeForm'
import ConfirmModal from '../src/components/ui/ConfirmModal'
import axios from '../src/api/client'

afterEach(() => vi.restoreAllMocks())

function stream(events, terminal=true) {
  const body = events.map((e) => `data: ${JSON.stringify(e)}\r\n\r\n`).join('') + (terminal ? 'data: {"type":"completion","source":"demo","verification":{"state":"mechanical_checks_only"}}\r\n\r\n' : '')
  const bytes = new TextEncoder().encode(body)
  return { ok:true, body:new ReadableStream({ start(controller) { for (let i=0;i<bytes.length;i+=3) controller.enqueue(bytes.slice(i,i+3)); controller.close() } }) }
}

describe('SSE and source contracts', () => {
  it('preserves split boundaries, CRLF and unicode', () => {
    let rest = '', events=[]
    const text = 'event: delta\r\ndata: {"token":"€ hello"}\r\n\r\n'
    for (const part of text) rest=parseSseBlocks(rest+part,(e) => events.push(e))
    expect(events).toEqual([{ token:'€ hello' }])
    expect(rest).toBe('')
  })
  it('rejects malformed and oversized events', () => {
    expect(() => parseSseBlocks('data: nope\n\n', () => {})).toThrow()
    expect(() => parseSseBlocks('x'.repeat(140000), () => {})).toThrow()
  })
  it.each(['javascript:alert(1)','data:text/html,x','https://u:p@example.com','/relative'])('rejects unsafe URL %s', (url) => expect(safeUrl(url)).toBeUndefined())
  it('allows an HTTPS source', () => expect(safeUrl('https://example.com/story')).toBe('https://example.com/story'))
})

it('uses synchronous conversation history and excludes incomplete replies', async () => {
  const calls=[]
  vi.stubGlobal('fetch',vi.fn(async (_url,opts) => { calls.push(JSON.parse(opts.body)); return stream([{ type:'delta', token:'€ grounded [PRICE]' }]) }))
  const { result }=renderHook(() => useChat('AAPL'))
  await act(async () => result.current.sendMessage('price'))
  expect(result.current.messages[1].content).toBe('€ grounded [PRICE]')
  expect(result.current.messages[1].complete).toBe(true)
  await act(async () => result.current.sendMessage('follow-up'))
  expect(calls[1].history).toHaveLength(2)
  expect(calls[1].ai_provider).toBe('auto')
})

it('marks a truncated reply unverified and excludes it from next history', async () => {
  const calls=[]
  vi.stubGlobal('fetch',vi.fn(async (_url,opts) => { calls.push(JSON.parse(opts.body)); return stream([{ type:'delta',token:'partial' }],false) }))
  const { result }=renderHook(() => useChat('AAPL'))
  await act(async () => result.current.sendMessage('price'))
  expect(result.current.error).toContain('before completion')
  expect(result.current.messages[1].failed).toBe(true)
  await act(async () => result.current.sendMessage('retry'))
  expect(calls[1].history.filter((m) => m.role==='assistant')).toHaveLength(0)
})

it('renders prediction provenance and experimental baseline status', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url) => ({ ok:true, json:async () => url==='/api/config' ? { demo:true,training_enabled:false } : {
    status:'simulated baseline', simulated:true, prediction:'UP', confidence:0.4,
    probabilities:{ up:.4,sideways:.3,down:.3 }, calibration:'not calibrated', forecast_origin:'2026-12-07',target_session:'2026-12-08',horizon_sessions:1,threshold:.005,model_version:'synthetic-prior-v1', model_accuracy:null,baseline_accuracy:null,
  } })))
  render(<MemoryRouter><PredictionBadge ticker="AAPL" /></MemoryRouter>)
  expect(await screen.findByText(/simulated baseline/)).toBeInTheDocument()
  expect(screen.getByText(/40.0% maximum/)).toBeInTheDocument()
  expect(screen.getByText(/Held-out accuracy: unavailable/)).toBeInTheDocument()
  expect(screen.queryByRole('button',{ name:'Start research training' })).not.toBeInTheDocument()
})

it('sentiment unavailable does not display fake neutral percentages', async () => {
  vi.spyOn(axios,'get').mockResolvedValue({ data:{ overall_label:'Unavailable',status:'unavailable',scored_count:0,article_count:0,failed_count:0,coverage:0,articles:[],reason:'Model not ready' } })
  render(<SentimentPanel ticker="AAPL" />)
  expect(await screen.findByText('Model not ready')).toBeInTheDocument()
  expect(screen.queryByText('Neutral')).not.toBeInTheDocument()
})

it('article failure and unsafe link are explicit', () => {
  render(<ArticleCard article={{ title:'<script>bad</script>',url:'javascript:alert(1)',sentiment:{ status:'unavailable' } }} />)
  expect(screen.getByText('Unavailable')).toBeInTheDocument()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(document.querySelector('script')).toBeNull()
})

it('chat narrative remains unverified after mechanical checks', () => {
  render(<MessageBubble message={{ id:'reply',role:'assistant',content:'<img src=x onerror=alert(1)>',timestamp:0,verification:{ state:'mechanical_checks_only' } }} />)
  expect(screen.getByText(/narrative remains unverified/)).toBeInTheDocument()
  expect(document.querySelector('img')).toBeNull()
})

it('confirmation modal traps focus and supports escape', async () => {
  const cancel=vi.fn()
  render(<ConfirmModal isOpen title="Delete practice record" onCancel={cancel} onConfirm={() => {}} />)
  const dialog=screen.getByRole('dialog')
  const buttons=dialog.querySelectorAll('button')
  buttons[buttons.length-1].focus()
  fireEvent.keyDown(dialog,{ key:'Tab' })
  expect(buttons[0]).toHaveFocus()
  fireEvent.keyDown(dialog,{ key:'Escape' })
  await waitFor(() => expect(cancel).toHaveBeenCalled())
})


it('editing a trade preserves fractional prices when only notes change', async () => {
  const submit=vi.fn().mockResolvedValue(undefined)
  vi.spyOn(axios,'get').mockResolvedValue({ data:{ symbol:'BRK-B',current_price:100 } })
  render(<TradeForm isOpen initialTrade={{ ticker:'BRK-B',action:'BUY',date:'2026-01-02',quantity:'0.12345678',price_per_share:'1.12345678',fees:'0.01',notes:'original' }} onClose={() => {}} onSubmit={submit} />)
  expect(screen.getByRole('spinbutton',{ name:'Price per share' })).toHaveValue(1.12345678)
  fireEvent.change(screen.getByRole('textbox',{ name:'Notes' }),{ target:{ value:'edited note' } })
  fireEvent.click(screen.getByRole('button',{ name:'Save changes' }))
  await waitFor(() => expect(submit).toHaveBeenCalled())
  expect(submit.mock.calls[0][0].price_per_share).toBe('1.12345678')
  expect(submit.mock.calls[0][0].quantity).toBe('0.12345678')
})
