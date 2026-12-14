'use client'
import { useEffect, useState } from 'react'
import { Flame } from 'lucide-react'
import CountUp from '@/components/CountUp'
import { vibrate, hapticImpact } from '@/lib/native/haptics'
import { isNativePlatform } from '@/lib/native/platform'

export default function StreakToast() {
  const [streak, setStreak] = useState(null)

  useEffect(() => {
    let timer
    const show = (event) => {
      setStreak(event.detail)
      if (isNativePlatform()) hapticImpact('medium')
      else vibrate('streak')
      clearTimeout(timer)
      timer = setTimeout(() => setStreak(null), 3500)
    }
    window.addEventListener('meddrill:streak', show)
    return () => { window.removeEventListener('meddrill:streak', show); clearTimeout(timer) }
  }, [])

  if (streak === null) return null

  return (
    <div role="status" className="notification-toast notification-pop streak">
      <Flame size={24} aria-hidden="true" />
      <div style={{ fontWeight: 700 }}>Streak: <CountUp value={streak} /> {streak === 1 ? 'day' : 'days'}</div>
    </div>
  )
}
