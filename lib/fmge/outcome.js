// The FMGE session students are asked about, and the retake rescue plan.
//
// LAST_FMGE is the most recent session whose result is out. Update it when
// NBEMS publishes the next result on natboard.edu.in.
export const LAST_FMGE = Object.freeze({
  session: '2026-10',
  label: 'FMGE October 2026',
  resultDate: '2026-11-30',
})

export const PASS_MARK = 150
const ASK_FOR_DAYS = 120
const DAY_MS = 24 * 60 * 60 * 1000

// Ask for a result once it is out, for a few months, until the student answers.
export function shouldAskForResult(reported, now = new Date(), last = LAST_FMGE) {
  if (reported) return false
  const out = Date.parse(`${last.resultDate}T00:00:00+05:30`)
  if (!Number.isFinite(out)) return false
  const since = (now.getTime() - out) / DAY_MS
  return since >= 0 && since <= ASK_FOR_DAYS
}

export function parseOutcome(body) {
  const outcome = body?.outcome
  if (!['passed', 'not_passed', 'did_not_sit'].includes(outcome)) return null
  let score = null
  if (body?.score !== undefined && body?.score !== null && body?.score !== '') {
    const n = Number(body.score)
    if (!Number.isInteger(n) || n < 0 || n > 300) return null
    score = n
  }
  // A passing score below the pass mark (or a failing one above it) is a typo.
  if (score !== null && outcome === 'passed' && score < PASS_MARK) return null
  if (score !== null && outcome === 'not_passed' && score >= PASS_MARK) return null
  if (outcome === 'did_not_sit') score = null
  return { outcome, score }
}

// Splits the marks still needed across the subjects that can give them, most
// gainable first, then paces them over the weeks left. The real score, when the
// student gave one, replaces MedDrill's estimate as the starting point.
export function planRetakeRescue({ score = null, passPlan = null, weeksLeft = null } = {}) {
  const start = Number.isInteger(score) ? score : (passPlan?.hasData ? passPlan.expectedScore : null)
  const gap = start === null ? null : Math.max(0, PASS_MARK + 10 - start) // aim 10 over the line
  const weeks = Number.isInteger(weeksLeft) && weeksLeft > 0 ? weeksLeft : 8

  const pool = (passPlan?.subjects || passPlan?.focus || [])
    .filter((s) => s.gainable > 0.5)
    .sort((a, b) => b.gainable - a.gainable)

  const targets = []
  let left = gap ?? 0
  for (const s of pool) {
    if (gap !== null && left <= 0) break
    const take = gap === null ? Math.round(s.gainable / 2) : Math.min(Math.round(s.gainable), Math.ceil(left))
    if (take <= 0) continue
    targets.push({ subject: s.subject, marks: take })
    left -= take
    if (targets.length === 5) break
  }

  return {
    start,
    gap,
    weeks,
    targets,
    mocksPerWeek: weeks <= 4 ? 3 : 2,
    questionsPerDay: gap === null ? 60 : Math.round(Math.min(150, Math.max(40, (gap * 12) / weeks)) / 10) * 10,
  }
}
