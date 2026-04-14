import { AnimatePresence, motion } from 'framer-motion'

const COLORS = ['#00B4D8', '#48BB78', '#F6AD55', '#8B5CF6', '#FFFFFF']

/**
 * @param {{ show: boolean, x?: string, y?: string }} props
 */
export default function SuccessBurst({ show, x = '50%', y = '24%' }) {
  const particles = Array.from({ length: 12 }).map((_, i) => {
    const angle = (i / 12) * Math.PI * 2
    const distance = 46 + (i % 3) * 12
    return {
      id: i,
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance,
      color: COLORS[i % COLORS.length],
    }
  })

  return (
    <AnimatePresence>
      {show ? (
        <div
          className="pointer-events-none absolute inset-0 z-40 overflow-hidden"
          aria-hidden
        >
          <div className="absolute" style={{ left: x, top: y }}>
            {particles.map((p) => (
              <motion.span
                key={p.id}
                className="absolute h-2 w-2 rounded-full"
                style={{ backgroundColor: p.color }}
                initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                animate={{
                  x: p.dx,
                  y: p.dy,
                  opacity: 0,
                  scale: 0.2,
                }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.75, ease: 'easeOut' }}
              />
            ))}
            <motion.span
              className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal"
              initial={{ scale: 0.25, opacity: 0.9 }}
              animate={{ scale: 2.5, opacity: 0 }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
            />
          </div>
        </div>
      ) : null}
    </AnimatePresence>
  )
}
