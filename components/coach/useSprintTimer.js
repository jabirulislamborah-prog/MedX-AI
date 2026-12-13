'use client'
import { useEffect, useState } from 'react'

// The countdown used by both sprint surfaces (coach page and dashboard).
// The end timestamp is the single source of truth: pausing moves it forward by
// the remaining time, so a tab that was asleep cannot make the block shorter.
export function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.round(totalSeconds))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

export function useSprintTimer() {
  const [endsAt, setEndsAt] = useState(null)
  const [remaining, setRemaining] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (endsAt === null || paused) return
    const id = setInterval(() => {
      const next = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
      setRemaining(next)
      if (next === 0) setPaused(true)
    }, 500)
    return () => clearInterval(id)
  }, [endsAt, paused])

  return {
    active: endsAt !== null,
    remaining,
    paused,
    done: endsAt !== null && remaining === 0,
    start(minutes) {
      setEndsAt(Date.now() + Number(minutes) * 60000)
      setRemaining(Number(minutes) * 60)
      setPaused(false)
    },
    toggle() {
      if (endsAt === null) return
      if (paused) {
        setEndsAt(Date.now() + remaining * 1000)
        setPaused(false)
        return
      }
      setRemaining(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
      setPaused(true)
    },
    stop() {
      setEndsAt(null)
      setRemaining(0)
      setPaused(false)
    },
  }
}
