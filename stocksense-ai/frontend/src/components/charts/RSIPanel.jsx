import {
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts'

/**
 * @param {{ data: Array<{ idx: number, rsi: number }> }} props
 */
export function RSIPanel({ data }) {
  const rows = Array.isArray(data) ? data : []

  return (
    <div role="img" aria-label={`RSI daily series: ${rows.length} observations; missing values are gaps`} className="relative h-[120px] w-full">
      <span className="absolute left-2 top-1 z-10 text-xs text-muted">RSI (14)</span>
      <ResponsiveContainer width="100%" height={120}>
        <LineChart data={rows} margin={{ top: 20, right: 12, left: 0, bottom: 0 }}>
          <ReferenceArea y1={70} y2={100} fill="rgba(252, 129, 129, 0.15)" />
          <ReferenceArea y1={0} y2={30} fill="rgba(72, 187, 120, 0.15)" />
          <XAxis dataKey="idx" type="number" domain={['dataMin', 'dataMax']} hide />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 30, 70, 100]}
            width={36}
            stroke="#8B949E"
            tick={{ fill: '#8B949E', fontSize: 10 }}
            axisLine={{ stroke: '#21262D' }}
            tickLine={{ stroke: '#21262D' }}
          />
          <ReferenceLine y={70} stroke="#FC8181" strokeDasharray="4 4" />
          <ReferenceLine y={30} stroke="#48BB78" strokeDasharray="4 4" />
          <Line
            type="monotone"
            dataKey="rsi"
            stroke="#00B4D8"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
