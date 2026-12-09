const key = 'stocksense-data-mode'
const mode = window.localStorage.getItem(key)

export function modeHeaders() {
  return mode === 'demo' || mode === 'market' ? { 'X-StockSense-Mode': mode } : {}
}

export function selectMode(demo) {
  window.localStorage.setItem(key, demo ? 'demo' : 'market')
  // Reload discards in-flight requests, charts, predictions and chat from the old mode.
  window.location.reload()
}
