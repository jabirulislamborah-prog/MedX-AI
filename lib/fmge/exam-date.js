// Next FMGE session. Update `date` (YYYY-MM-DD, IST exam day) the day NBEMS
// announces it on natboard.edu.in. Until then the dashboard shows the window.
export const NEXT_FMGE = Object.freeze({
  date: null,
  window: 'January–February 2027',
  checkedOn: '2026-12-15',
})

const DAY_MS = 24 * 60 * 60 * 1000

// Whole days from today (IST) to the exam day. 0 means the exam is today.
export function examCountdown(exam = NEXT_FMGE, now = new Date()) {
  if (!exam?.date || !/^\d{4}-\d{2}-\d{2}$/.test(exam.date)) {
    return { status: 'tba', window: exam?.window ?? null }
  }
  const examDay = Date.parse(`${exam.date}T00:00:00+05:30`)
  const istToday = new Date(now.getTime() + 5.5 * 60 * 60 * 1000)
  const today = Date.UTC(istToday.getUTCFullYear(), istToday.getUTCMonth(), istToday.getUTCDate()) - 5.5 * 60 * 60 * 1000
  const days = Math.round((examDay - today) / DAY_MS)
  if (days < 0) return { status: 'past', window: exam.window ?? null }
  const dateLabel = new Date(examDay).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
  return { status: 'scheduled', days, weeks: Math.floor(days / 7), dateLabel }
}
