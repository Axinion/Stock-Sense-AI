import { create } from 'zustand'

export const useStockStore = create((set, get) => ({
  activeTicker: null,
  setActiveTicker: (ticker) => {
    if (ticker === null || ticker === undefined) {
      set({ activeTicker: null })
      return
    }
    const s = String(ticker).trim().toUpperCase()
    set({ activeTicker: s || null })
  },

  /** After first explicit search/card selection, dashboard shows the hero instead of welcome */
  hasSelectedStock: false,
  setHasSelectedStock: (value) => set({ hasSelectedStock: !!value }),

  quoteData: null,
  setQuoteData: (data) => set({ quoteData: data }),

  historyData: [],
  setHistoryData: (data) => set({ historyData: Array.isArray(data) ? data : [] }),

  indicatorData: null,
  setIndicatorData: (data) => set({ indicatorData: data }),

  chatDrawerOpen: false,
  setChatDrawerOpen: (value) => set({ chatDrawerOpen: !!value }),
  toggleChatDrawer: () =>
    set((s) => ({ chatDrawerOpen: !s.chatDrawerOpen })),

  chatIsStreaming: false,
  setChatIsStreaming: (value) => set({ chatIsStreaming: !!value }),

  keyboardHelpOpen: false,
  setKeyboardHelpOpen: (value) => set({ keyboardHelpOpen: !!value }),

  searchFocusHandler: null,
  setSearchFocusHandler: (fn) =>
    set({ searchFocusHandler: typeof fn === 'function' ? fn : null }),
  requestSearchFocus: () => get().searchFocusHandler?.(),

  searchBlurHandler: null,
  setSearchBlurHandler: (fn) =>
    set({ searchBlurHandler: typeof fn === 'function' ? fn : null }),
  requestSearchBlur: () => get().searchBlurHandler?.(),

  journalCloseTradeForm: null,
  registerJournalCloseTradeForm: (fn) =>
    set({ journalCloseTradeForm: typeof fn === 'function' ? fn : null }),

  journalOpenTradeForm: null,
  registerJournalOpenTradeForm: (fn) =>
    set({ journalOpenTradeForm: typeof fn === 'function' ? fn : null }),

  chartRefetch: null,
  registerChartRefetch: (fn) =>
    set({ chartRefetch: typeof fn === 'function' ? fn : null }),

  watchlistRefresh: null,
  registerWatchlistRefresh: (fn) =>
    set({ watchlistRefresh: typeof fn === 'function' ? fn : null }),

  journalRefresh: null,
  registerJournalRefresh: (fn) =>
    set({ journalRefresh: typeof fn === 'function' ? fn : null }),

  chartTimeframeByIndex: null,
  registerChartTimeframeByIndex: (fn) =>
    set({ chartTimeframeByIndex: typeof fn === 'function' ? fn : null }),
}))
