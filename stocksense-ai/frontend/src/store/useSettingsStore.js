import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export const useSettingsStore = create(
  persist(
    (set) => ({
      defaultTicker: 'AAPL',
      refreshInterval: 60,
      chartType: 'candlestick',
      showPremarket: true,
      aiProvider: 'auto',
      newsCount: 10,
      theme: 'dark',
      compactMode: false,
      showKeyboardHints: true,

      setDefaultTicker: (v) =>
        set({
          defaultTicker: String(v || '')
            .trim()
            .toUpperCase()
            .slice(0, 20) || 'AAPL',
        }),
      setRefreshInterval: (n) => {
        const t = Math.min(300, Math.max(15, Number(n) || 60))
        const rounded = Math.round(t / 15) * 15
        set({ refreshInterval: rounded })
      },
      setChartType: (v) =>
        set({ chartType: v === 'line' ? 'line' : 'candlestick' }),
      setShowPremarket: (v) => set({ showPremarket: !!v }),
      setAiProvider: (v) => {
        const x = String(v || 'auto').toLowerCase()
        if (x === 'groq' || x === 'ollama' || x === 'auto') set({ aiProvider: x })
        else set({ aiProvider: 'auto' })
      },
      setNewsCount: (n) => {
        const c = Number(n)
        const step = 5
        const rounded = Math.round(c / step) * step
        set({ newsCount: Math.min(20, Math.max(5, rounded || 10)) })
      },
      setTheme: (v) => set({ theme: v === 'light' ? 'light' : 'dark' }),
      setCompactMode: (v) => set({ compactMode: !!v }),
      setShowKeyboardHints: (v) => set({ showKeyboardHints: !!v }),
    }),
    { name: 'stocksense-settings' },
  ),
)
