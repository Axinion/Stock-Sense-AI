import { AnimatePresence, MotionConfig } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { ChatDrawer } from './components/layout/ChatDrawer'
import { Sidebar } from './components/layout/Sidebar'
import { TopBar } from './components/layout/TopBar'
import ErrorBoundary from './components/ui/ErrorBoundary'
import KeyboardHelp from './components/ui/KeyboardHelp'
import PageTransition from './components/ui/PageTransition'
import ToastContainer from './components/ui/ToastContainer'
import { useRuntimeConfig } from './hooks/useRuntimeConfig'
import { useAIStatus } from './hooks/useAIStatus'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useSettingsStore } from './store/useSettingsStore'
import { useStockStore } from './store/useStockStore'
import { useToastStore } from './store/useToastStore'
import ChartPage from './pages/ChartPage'
import Chat from './pages/Chat'
import Dashboard from './pages/Dashboard'
import JournalPage from './pages/JournalPage'
import SettingsPage from './pages/SettingsPage'
import WatchlistPage from './pages/WatchlistPage'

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

function AnimatedOutlet() {
  const location = useLocation()
  return (
    <AnimatePresence mode="wait">
      <PageTransition key={location.pathname}>
        <ErrorBoundary>
          <Outlet />
        </ErrorBoundary>
      </PageTransition>
    </AnimatePresence>
  )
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
      <SettingsEffects />
      <AppInit />
      <ErrorBoundary>
        <Sidebar />
      </ErrorBoundary>
      <div className="relative z-10 ml-16 flex min-h-screen flex-col">
        <ErrorBoundary>
          <TopBar />
        </ErrorBoundary>
        <main className="relative w-full flex-1 overflow-y-auto pt-14">
          <div role="status" className="border-b border-teal/30 bg-navy-card px-4 py-2 text-xs text-teal">{!config ? 'Checking data mode…' : config.demo ? 'SIMULATED DEMO — all prices, articles, predictions and chat are synthetic. Journal entries are local practice records.' : 'Research only — delayed completed-bar snapshots, experimental models; not financial advice.'}</div>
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
        <Route element={<AnimatedOutlet />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/chart" element={<ChartPage />} />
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
