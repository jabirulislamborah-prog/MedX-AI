'use client'
import { useEffect, useState } from 'react'

// Counts from 0 to `value`. Shows the final number at once for people who ask
// for reduced motion.
export default function CountUp({ value, duration = 700 }) {
  const [shown, setShown] = useState(0)

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame
    const start = performance.now()
    const tick = (now) => {
      const progress = still ? 1 : Math.min(1, (now - start) / duration)
      setShown(Math.round(value * progress))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return <span>{shown.toLocaleString()}</span>
}
