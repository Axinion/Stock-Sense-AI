import { motion as M } from 'framer-motion'

export default function PageTransition({ children }) {
  return (
    <div className="relative min-h-full w-full">
      <M.div
        className="relative min-h-full w-full"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
      >
        {children}
      </M.div>
    </div>
  )
}
