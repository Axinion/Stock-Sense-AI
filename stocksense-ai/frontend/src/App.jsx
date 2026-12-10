import { MotionConfig } from 'framer-motion'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { ChatDrawer } from './components/layout/ChatDrawer'
import { Sidebar } from './components/layout/Sidebar'
import { TopBar } from './components/layout/TopBar'
import ErrorBoundary from './components/ui/ErrorBoundary'
import KeyboardHelp from './components/ui/KeyboardHelp'
import ToastContainer from './components/ui/ToastContainer'
import { useRuntimeConfig } from './hooks/useRuntimeConfig'
import { useAIStatus } from './hooks/useAIStatus'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useSettingsStore } from './store/useSettingsStore'
import { useStockStore } from './store/useStockStore'
import { useToastStore } from './store/useToastStore'
const ChartPage = lazy(() => import('./pages/ChartPage'))
const ModelsPage = lazy(() => import('./pages/ModelsPage'))
const MoversPage = lazy(() => import('./pages/MoversPage'))
const OpportunitiesPage = lazy(() => import('./pages/OpportunitiesPage'))
const Chat = lazy(() => import('./pages/Chat'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const JournalPage = lazy(() => import('./pages/JournalPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const WatchlistPage = lazy(() => import('./pages/WatchlistPage'))

function SettingsEffects() {
  const [hydrated, setHydrated] = useState(() => useSettingsStore.persist.hasHydrated())
  useEffect(() => {
    return useSettingsStore.persist.onFinishHydration(() => setHydrated(true))
  }, [])
  const initRef = useRef(false)
  const setActiveTicker = useStockStore((s) => s.setActiveTicker)
  useEffect(() => {
    if (!hydrated || initRef.current) return
    initRef.current = true
    if (useStockStore.getState().activeTicker == null) {
      setActiveTicker(useSettingsStore.getState().defaultTicker)
    }
  }, [hydrated, setActiveTicker])

  const compactMode = useSettingsStore((s) => s.compactMode)
  useEffect(() => {
    document.body.classList.toggle('compact', compactMode)
    return () => document.body.classList.remove('compact')
  }, [compactMode])

  return null
}

function AppInit() {
  const ai = useAIStatus()
  const warnedRef = useRef(false)
  const warning = useToastStore((s) => s.warning)

  useEffect(() => {
    if (ai.loading) return
    if (warnedRef.current) return
    if (ai.activeService !== 'demo' && !ai.groqAvailable && !ai.ollamaAvailable) {
      warnedRef.current = true
      warning(
        '⚠️ No AI service detected. Check GROQ_API_KEY or start Ollama.',
        6000,
      )
    }
  }, [ai.loading, ai.activeService, ai.groqAvailable, ai.ollamaAvailable, warning])

  return null
}

function WorkspaceOutlet() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    document.getElementById('main-content')?.focus({ preventScroll:true })
  }, [pathname])
  return <ErrorBoundary><Suspense fallback={<div role="status" className="page-shell text-sm text-muted">Opening workspace…</div>}><Outlet /></Suspense></ErrorBoundary>
}

function AppLayout() {
  const config = useRuntimeConfig()
  useKeyboardShortcuts()
  return (
    <div className="relative min-h-screen min-w-0 overflow-hidden bg-navy">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="ambient-orb absolute -left-24 top-10 h-56 w-56 rounded-full bg-teal/40" />
        <div
          className="ambient-orb absolute right-10 top-36 h-52 w-52 rounded-full bg-blue-400/30"
          style={{ animationDelay: '1.2s' }}
        />
        <div
          className="ambient-orb absolute bottom-10 left-1/3 h-64 w-64 rounded-full bg-purple-500/20"
          style={{ animationDelay: '2.2s' }}
        />
      </div>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <SettingsEffects />
      <AppInit />
      <ErrorBoundary>
        <Sidebar />
      </ErrorBoundary>
      <div className="app-shell relative z-10 flex min-h-screen flex-col">
        <ErrorBoundary>
          <TopBar />
        </ErrorBoundary>
        <main id="main-content" tabIndex={-1} className="app-main relative w-full flex-1">
          <div role="status" className="mode-notice">{!config ? 'Checking data mode…' : config.demo ? 'SIMULATED DEMO — all prices, articles, predictions and chat are synthetic. Journal entries are local practice records.' : 'Research only — delayed completed-bar snapshots, experimental models; not financial advice.'}</div>
          <Outlet />
        </main>
        <ChatDrawer />
      </div>
      <KeyboardHelp />
    </div>
  )
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route element={<WorkspaceOutlet />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/chart" element={<ChartPage />} />
          <Route path="/models" element={<ModelsPage />} />
          <Route path="/movers" element={<MoversPage />} />
          <Route path="/opportunities" element={<OpportunitiesPage />} />
          <Route path="/watchlist" element={<WatchlistPage />} />
          <Route path="/journal" element={<JournalPage />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user"><BrowserRouter>
      <AppRoutes />
      <ToastContainer />
    </BrowserRouter></MotionConfig>
  )
}
