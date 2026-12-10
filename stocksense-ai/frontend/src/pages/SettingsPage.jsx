import { selectMode } from '../api/mode'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import axios from '../api/client'
import { useCallback, useEffect, useState } from 'react'
import ConfirmModal from '../components/ui/ConfirmModal'
import Skeleton from '../components/ui/Skeleton'
import ToggleSwitch from '../components/ui/ToggleSwitch'
import { useAIStatus } from '../hooks/useAIStatus'
import { useSettingsStore } from '../store/useSettingsStore'
import { toastActions } from '../store/useToastStore'

function SectionTitle({ children }) {
  return (
    <h2 className="mb-4 border-b border-navy-border pb-2 text-sm font-semibold uppercase tracking-wide text-muted">
      {children}
    </h2>
  )
}

function RadioPill({ name, value, current, label, onChange }) {
  const active = current === value
  return (
    <label className="cursor-pointer">
      <input
        type="radio"
        name={name}
        value={value}
        checked={active}
        onChange={() => onChange(value)}
        className="sr-only"
      />
      <span
        className={
          active
            ? 'inline-flex rounded-md bg-teal px-3 py-1.5 text-sm font-medium text-navy'
            : 'inline-flex rounded-md border border-navy-border bg-navy-card px-3 py-1.5 text-sm font-medium text-muted hover:text-white'
        }
      >
        {label}
      </span>
    </label>
  )
}

function formatBytes(n) {
  if (n == null || Number.isNaN(Number(n))) return '—'
  const v = Number(n)
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
  return `${(v / (1024 * 1024)).toFixed(2)} MB`
}

function formatTrainedAt(s) {
  if (!s) return '—'
  try {
    const d = new Date(s)
    return Number.isNaN(d.getTime()) ? String(s) : d.toLocaleString()
  } catch {
    return String(s)
  }
}

export default function SettingsPage() {
  const config = useRuntimeConfig()
  const toast = toastActions
  const saved = useCallback(() => toast.success('✅ Saved', 1500), [toast])
  const ai = useAIStatus()

  const defaultTicker = useSettingsStore((s) => s.defaultTicker)
  const setDefaultTicker = useSettingsStore((s) => s.setDefaultTicker)
  const refreshInterval = useSettingsStore((s) => s.refreshInterval)
  const setRefreshInterval = useSettingsStore((s) => s.setRefreshInterval)
  const chartType = useSettingsStore((s) => s.chartType)
  const setChartType = useSettingsStore((s) => s.setChartType)
  const showPremarket = useSettingsStore((s) => s.showPremarket)
  const setShowPremarket = useSettingsStore((s) => s.setShowPremarket)
  const aiProvider = useSettingsStore((s) => s.aiProvider)
  const setAiProvider = useSettingsStore((s) => s.setAiProvider)
  const newsCount = useSettingsStore((s) => s.newsCount)
  const setNewsCount = useSettingsStore((s) => s.setNewsCount)
  const compactMode = useSettingsStore((s) => s.compactMode)
  const setCompactMode = useSettingsStore((s) => s.setCompactMode)
  const showKeyboardHints = useSettingsStore((s) => s.showKeyboardHints)
  const setShowKeyboardHints = useSettingsStore((s) => s.setShowKeyboardHints)

  const [models, setModels] = useState([])
  const [modelsLoading, setModelsLoading] = useState(true)
  const [journalStats, setJournalStats] = useState(null)
  const [trainTicker, setTrainTicker] = useState('')
  const [training, setTraining] = useState(false)

  const [clearWlOpen, setClearWlOpen] = useState(false)
  const [clearTradesOpen, setClearTradesOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const loadModels = useCallback(async () => {
    setModelsLoading(true)
    try {
      const { data } = await axios.get('/api/predict/models')
      setModels(Array.isArray(data) ? data : [])
    } catch {
      setModels([])
    } finally {
      setModelsLoading(false)
    }
  }, [])

  const loadStats = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/journal/stats')
      setJournalStats(data && typeof data === 'object' ? data : null)
    } catch {
      setJournalStats(null)
    }
  }, [])

  useEffect(() => {
    void loadModels()
    void loadStats()
  }, [loadModels, loadStats])

  const aiStatusLine = () => {
    if (ai.loading) return 'Checking AI services…'
    if (ai.activeService === 'demo') return 'Simulated AI demo'
    if (ai.activeService === 'groq') return `Groq configured · ${ai.model || 'cloud model'}`
    if (ai.activeService === 'ollama') return 'Ollama ✅ Running'
    return '❌ Offline'
  }

  const onRetrain = async (sym) => {
    const t = String(sym || '').trim().toUpperCase()
    if (!t) return
    setTraining(true)
    try {
      await axios.post(`/api/predict/train/${encodeURIComponent(t)}?period=5y`)
      toast.success(`Training started for ${t}`)
      saved()
      void loadModels()
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Train failed'
      toast.error(msg)
    } finally {
      setTraining(false)
    }
  }

  const onTrainNew = async () => {
    const t = trainTicker.trim().toUpperCase()
    if (!/^(?:[A-Z][A-Z0-9]{0,9}(?:[.-][A-Z0-9]{1,5})?|\^[A-Z]{1,8})$/.test(t)) {
      toast.warning('Enter a valid ticker (1–5 letters)')
      return
    }
    setTrainTicker('')
    await onRetrain(t)
  }

  const clearWatchlist = async () => {
    setBusy(true)
    try {
      await axios.delete('/api/journal/watchlist/all', { headers: { 'X-Confirm-Delete': 'all watchlist' } })
      toast.success('Watchlist cleared')
      saved()
      setClearWlOpen(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }

  const clearAllTrades = async () => {
    setBusy(true)
    try {
      await axios.delete('/api/journal/trades/all', { headers: { 'X-Confirm-Delete': 'all trades' } })
      toast.success('All trades deleted')
      saved()
      setClearTradesOpen(false)
      void loadStats()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-shell">
      <p className="page-eyebrow mb-2">Make it your workspace</p>
      <h1 className="page-title">Settings</h1>
      <p className="mt-2 text-sm text-muted">Data sources, AI preferences, and the way you work.</p>
      <nav aria-label="Settings sections" className="mt-6 flex flex-wrap gap-2">{[['market-data','Market data'],['charts','Charts'],['ai-assistant','AI assistant'],['appearance','Appearance'],['data-storage','Data & storage']].map(([id,label]) => <a key={id} href={`#${id}`} className="rounded-lg border border-navy-border bg-navy-card px-3 py-2 text-xs text-muted hover:border-teal/40 hover:text-teal">{label}</a>)}</nav>

      <div className="settings-sections mt-6 max-w-5xl space-y-6">
        <section id="market-data">
          <SectionTitle>Market Data</SectionTitle>
          {config ? (
            <div className="mb-6 rounded-lg border border-navy-border bg-navy-card p-4">
              {config.mode_switch_allowed ? (
                <ToggleSwitch
                  checked={config.demo}
                  onChange={selectMode}
                  label="Demo mode"
                  hint="On: simulated prices, news, predictions and chat. Off: market data from external providers. Switching reloads the app."
                />
              ) : <div>
                <p className="text-sm text-muted">Demo mode is locked on this public instance.</p>
                <button type="button" onClick={() => selectMode(true)} className="mt-2 text-sm text-teal hover:underline">Reload in demo mode</button>
              </div>}
              <p className="mt-3 text-xs text-teal">
                {config.demo ? 'SIMULATED — sample data only.' : 'MARKET DATA — delayed completed daily closes, not real-time quotes.'}
              </p>
              <p className="mt-2 text-xs text-muted">Your selection is saved in this browser. Each mode keeps a separate journal and watchlist. Market mode needs internet; optional news and AI need configured providers. Unavailable data stays unavailable.</p>
            </div>
          ) : <p className="mb-6 text-xs text-muted">Connecting to data mode settings…</p>}
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-white">Default ticker on startup</label>
              <p className="mt-1 text-xs text-muted">
                This ticker loads automatically when you open the app
              </p>
              <input
                type="text"
                value={defaultTicker}
                onChange={(e) => {
                  setDefaultTicker(e.target.value)
                  saved()
                }}
                className="mt-2 h-10 w-full max-w-xs rounded-md border border-navy-border bg-navy px-3 font-mono text-sm uppercase text-white outline-none focus:border-teal"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-white">Auto-refresh interval</label>
              <p className="mt-1 text-sm text-teal">Every {refreshInterval} seconds</p>
              <input
                type="range"
                min={15}
                max={300}
                step={15}
                value={refreshInterval}
                onChange={(e) => {
                  setRefreshInterval(Number(e.target.value))
                  saved()
                }}
                className="mt-2 w-full max-w-md accent-teal"
              />
            </div>
            <ToggleSwitch
              checked={showPremarket}
              onChange={(v) => {
                setShowPremarket(v)
                saved()
              }}
              label="Show Pre/After Market"
              hint="Stored for future chart session support"
            />
          </div>
        </section>

        <section id="charts">
          <SectionTitle>Charts</SectionTitle>
          <p className="mb-3 text-xs text-muted">Default chart type on the Chart page</p>
          <div className="flex flex-wrap gap-2">
            <RadioPill
              name="chartType"
              value="candlestick"
              current={chartType}
              label="Candlestick"
              onChange={(v) => {
                setChartType(v)
                saved()
              }}
            />
            <RadioPill
              name="chartType"
              value="line"
              current={chartType}
              label="Line"
              onChange={(v) => {
                setChartType(v)
                saved()
              }}
            />
          </div>
        </section>

        <section id="ai-assistant">
          <SectionTitle>AI Assistant</SectionTitle>
          <div className="space-y-6">
            <div>
              <p className="mb-3 text-xs text-muted">Auto uses local Ollama only. Selecting Groq sends your messages and public evidence to its cloud API; provider charges may apply.</p>
              <div className="flex flex-wrap gap-2">
                <RadioPill
                  name="aiProvider"
                  value="auto"
                  current={aiProvider}
                  label="Auto"
                  onChange={(v) => {
                    setAiProvider(v)
                    saved()
                  }}
                />
                <RadioPill
                  name="aiProvider"
                  value="groq"
                  current={aiProvider}
                  label="Groq Only"
                  onChange={(v) => {
                    setAiProvider(v)
                    saved()
                  }}
                />
                <RadioPill
                  name="aiProvider"
                  value="ollama"
                  current={aiProvider}
                  label="Ollama Only"
                  onChange={(v) => {
                    setAiProvider(v)
                    saved()
                  }}
                />
              </div>
            </div>
            <div className="rounded-lg border border-navy-border bg-navy-card px-4 py-3 text-sm text-white">
              Current status: <span className="font-medium">{aiStatusLine()}</span>
            </div>
            <div>
              <label className="block text-sm font-medium text-white">News article count</label>
              <p className="mt-1 text-sm text-teal">{newsCount} articles</p>
              <input
                type="range"
                min={5}
                max={20}
                step={5}
                value={newsCount}
                onChange={(e) => {
                  setNewsCount(Number(e.target.value))
                  saved()
                }}
                className="mt-2 w-full max-w-md accent-teal"
              />
            </div>
          </div>
        </section>

        <section id="appearance">
          <SectionTitle>Appearance</SectionTitle>
          <div className="space-y-4">
            <ToggleSwitch
              checked={compactMode}
              onChange={(v) => {
                setCompactMode(v)
                saved()
              }}
              label="Compact mode"
              hint="Tighter spacing across the app"
            />
            <ToggleSwitch
              checked={showKeyboardHints}
              onChange={(v) => {
                setShowKeyboardHints(v)
                saved()
              }}
              label="Show keyboard hints"
              hint="Shortcut labels in sidebar tooltips"
            />
          </div>
        </section>

        <section id="data-storage">
          <SectionTitle>Data &amp; Storage</SectionTitle>
          <div className="space-y-8">
            <div>
              <h3 className="mb-2 text-sm font-medium text-white">Trained models</h3>
              {modelsLoading ? (
                <div className="space-y-2">
                  <Skeleton height="40px" rounded="lg" />
                  <Skeleton height="40px" rounded="lg" />
                </div>
              ) : models.length === 0 ? (
                <p className="text-sm text-muted">No trained models found in data/</p>
              ) : (
                <ul className="space-y-2">
                  {models.map((m) => (
                    <li
                      key={m.ticker}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy-border bg-navy px-3 py-2"
                    >
                      <div className="font-mono text-sm text-white">{m.ticker}</div>
                      <div className="text-xs text-muted">
                        Acc:{' '}
                        {m.accuracy == null
                          ? '—'
                          : (() => {
                              const a = Number(m.accuracy)
                              if (Number.isNaN(a)) return '—'
                              return a <= 1 ? `${(a * 100).toFixed(1)}%` : `${a.toFixed(1)}%`
                            })()}{' '}
                        · {formatTrainedAt(m.trained_at)}
                      </div>
                      <button
                        type="button"
                        disabled={training}
                        onClick={() => onRetrain(m.ticker)}
                        className="rounded-md border border-navy-border px-2 py-1 text-xs text-teal hover:border-teal disabled:opacity-40"
                      >
                        Retrain
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex flex-wrap items-end gap-2">
                <div>
                  <label className="block text-xs text-muted">Train new model</label>
                  <input
                    type="text"
                    value={trainTicker}
                    onChange={(e) => setTrainTicker(e.target.value.toUpperCase())}
                    placeholder="TICKER"
                    className="mt-1 h-9 w-32 rounded-md border border-navy-border bg-navy px-2 font-mono text-sm uppercase text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={training}
                  onClick={() => void onTrainNew()}
                  className="rounded-md bg-teal px-4 py-2 text-sm font-medium text-navy hover:bg-teal-light disabled:opacity-40"
                >
                  Train New Model
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-navy-border bg-navy-card p-4">
              <h3 className="text-sm font-medium text-white">Database</h3>
              <dl className="mt-2 space-y-1 text-sm text-muted">
                <div className="flex justify-between gap-4">
                  <dt>Total trades</dt>
                  <dd className="font-mono text-white">{journalStats?.total_trades ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>DB size (estimate)</dt>
                  <dd className="font-mono text-white">
                    {journalStats?.db_size_bytes != null ? formatBytes(journalStats.db_size_bytes) : '—'}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => void loadStats()}
                className="mt-3 text-xs text-teal hover:underline"
              >
                Refresh stats
              </button>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setClearWlOpen(true)}
                className="rounded-lg border border-navy-border px-4 py-2 text-sm text-white hover:border-teal"
              >
                Clear Watchlist
              </button>
              <button
                type="button"
                onClick={() => setClearTradesOpen(true)}
                className="rounded-lg bg-danger px-4 py-2 text-sm font-medium text-white hover:opacity-90"
              >
                Clear All Trades
              </button>
            </div>
            <p className="text-xs text-danger">
              Clear All Trades permanently deletes all trade history. This cannot be undone.
            </p>
          </div>
        </section>

        <section id="about">
          <SectionTitle>About</SectionTitle>
          <div className="space-y-2 text-sm text-muted">
            <p className="text-white">StockSense AI v1.0.0</p>
            <p>Stack: React + FastAPI + Groq + FinBERT + XGBoost</p>
            <p>Built by Qumple · Personal Use Only · Not Financial Advice</p>
            <p>
              <a
                href="https://github.com/"
                target="_blank"
                rel="noreferrer"
                className="text-teal hover:underline"
              >
                GitHub
              </a>
              {' · '}
              <a href="/" className="text-teal hover:underline">
                Documentation
              </a>
            </p>
          </div>
        </section>
      </div>

      <ConfirmModal
        isOpen={clearWlOpen}
        title="Clear watchlist?"
        message="Remove every ticker from your watchlist. This cannot be undone from here except by re-adding tickers."
        confirmLabel="Clear watchlist"
        confirmColor="#00B4D8"
        onCancel={() => setClearWlOpen(false)}
        onConfirm={() => void clearWatchlist()}
      />
      <ConfirmModal
        isOpen={clearTradesOpen}
        title="Delete all trades?"
        message="This permanently deletes all trade history from the journal database."
        confirmLabel="Delete all"
        confirmColor="#FC8181"
        onCancel={() => setClearTradesOpen(false)}
        onConfirm={() => void clearAllTrades()}
      />
      {busy ? <span className="sr-only">Working…</span> : null}
    </div>
  )
}
