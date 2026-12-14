'use client'
// Records today's study day and announces the streak only when it goes up.
export async function keepStreak() {
  // Once per day per browser is enough: the server counts days, not answers.
  const today = new Date().toISOString().slice(0, 10)
  try {
    if (window.localStorage.getItem('meddrill:studied') === today) return
    const response = await fetch('/api/profile/streak', { method: 'POST' })
    const data = await response.json()
    if (response.ok) window.localStorage.setItem('meddrill:studied', today)
    if (response.ok && data.message === 'streak_updated') {
      window.dispatchEvent(new CustomEvent('meddrill:streak', { detail: data.streak }))
    }
  } catch {}
}
