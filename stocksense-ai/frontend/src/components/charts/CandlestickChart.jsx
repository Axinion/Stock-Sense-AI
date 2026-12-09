import {
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
} from 'lightweight-charts'
import { useEffect, useRef } from 'react'

const UP = 'rgba(72, 187, 120, 0.2)'
const DOWN = 'rgba(252, 129, 129, 0.2)'

/**
 * @param {{ data: Array<{ time: number, open: number, high: number, low: number, close: number, volume?: number }>, chartType?: 'candlestick' | 'line' }} props
 */
export function CandlestickChart({ data, chartType = 'candlestick' }) {
  const containerRef = useRef(null)
  const apiRef = useRef(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#161B22' },
        textColor: '#8B949E',
      },
      grid: {
        vertLines: { color: '#21262D' },
        horzLines: { color: '#21262D' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#21262D' },
      timeScale: { borderColor: '#21262D' },
    })

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    })

    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.75, bottom: 0 },
    })

    let mainSeries
    if (chartType === 'line') {
      mainSeries = chart.addSeries(LineSeries, {
        color: '#00B4D8',
        lineWidth: 2,
      })
      mainSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.05, bottom: 0.25 },
      })
    } else {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: '#48BB78',
        downColor: '#FC8181',
        wickUpColor: '#48BB78',
        wickDownColor: '#FC8181',
        borderVisible: false,
      })
      mainSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.05, bottom: 0.25 },
      })
    }

    apiRef.current = { chart, mainSeries, volumeSeries, chartType }

    return () => {
      apiRef.current = null
      chart.remove()
    }
  }, [chartType])

  useEffect(() => {
    const api = apiRef.current
    if (!api) return

    const { chart, mainSeries, volumeSeries, chartType: mode } = api
    const rows = data || []

    if (mode === 'line') {
      const lineData = rows.map(({ time, close }) => ({
        time,
        value: close,
      }))
      mainSeries.setData(lineData)
    } else {
      const candles = rows.map(({ time, open, high, low, close }) => ({
        time,
        open,
        high,
        low,
        close,
      }))
      mainSeries.setData(candles)
    }

    const vol = rows.map(({ time, open, close, volume }) => {
      const v = volume ?? 0
      const up = close >= open
      return {
        time,
        value: v,
        color: up ? UP : DOWN,
      }
    })

    volumeSeries.setData(vol)
    chart.timeScale().fitContent()
  }, [data, chartType])

  return <div role="img" aria-label={`USD OHLCV chart, ${data?.length || 0} bars; UTC session-date axis. Missing bars are not filled.`} ref={containerRef} className="h-full w-full min-h-[200px]" />
}
