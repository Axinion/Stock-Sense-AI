import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts'

/**
 * @param {{ data: Array<{ idx: number, macd: number, signal: number, histogram: number }> }} props
 */
export function MACDPanel({ data }) {
  const rows = Array.isArray(data) ? data : []

  return (
    <div role="img" aria-label={`MACD daily series: ${rows.length} observations; missing values are gaps`} className="relative h-[120px] w-full">
      <span className="absolute left-2 top-1 z-10 text-xs text-muted">MACD (12,26,9)</span>
      <ResponsiveContainer width="100%" height={120}>
        <ComposedChart data={rows} margin={{ top: 20, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#21262D" vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="idx" type="number" domain={['dataMin', 'dataMax']} hide />
          <YAxis
            width={44}
            stroke="#8B949E"
            tick={{ fill: '#8B949E', fontSize: 10 }}
            axisLine={{ stroke: '#21262D' }}
            tickLine={{ stroke: '#21262D' }}
          />
          <Bar dataKey="histogram" isAnimationActive={false} barSize={4}>
            {rows.map((entry, i) => (
              <Cell
                key={i}
                fill={entry.histogram >= 0 ? '#48BB78' : '#FC8181'}
              />
            ))}
          </Bar>
          <Line
            type="monotone"
            dataKey="macd"
            stroke="#00B4D8"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
          <Line
            type="monotone"
            dataKey="signal"
            stroke="#F6AD55"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
