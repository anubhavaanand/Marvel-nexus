'use client'

import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'

export default function RestrictedAccessMotion({ children }: { children: ReactNode }) {
  // #583: honour prefers-reduced-motion — the JS-driven animation bypasses the
  // global CSS reduced-motion block.
  const reduced = useReducedMotion() ?? false
  return (
    <motion.div
      className="glass-panel max-w-md w-full p-8 rounded-2xl text-center relative z-10 border-cyan-500/30"
      initial={reduced ? false : { scale: 0.9, opacity: 0 }}
      animate={reduced ? undefined : { scale: 1, opacity: 1 }}
    >
      {children}
    </motion.div>
  )
}
