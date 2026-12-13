// Weak-spot engine — pure scoring used by /api/weak-spots and voice sessions.
//
// Inputs are already-enriched rows (the API joins attempts to questions and
// cards to their document subject before calling computeWeakSpots):
//   attempts: [{ subject, topic, exam, is_correct, created_at }]
//   cards:    [{ subject, topic, ease_factor, interval_days, repetitions,
//                next_review_at, low_rating_count }]
//   reviews:  [{ rating, created_at }]  (latest flashcard ratings, any topic)
//
// The live flashcards table has no review_count column, so struggling cards are
// counted from flashcard_reviews (low_rating_count) rather than a stored total.
//
// Rules (from the approved plan):
//   weak      = attempts >= 5 AND accuracy < 60%
//               OR cards with rating <= 2 and ease < 1.8 (grouped by topic)
//   strength  = attempts >= 5 AND accuracy >= 80%
//   coldStart = fewer than 5 attempts AND fewer than 5 reviews -> no weak
//               list; caller falls back to due flashcards.

export const WEAK_ACCURACY = 0.6
export const STRONG_ACCURACY = 0.8
export const MIN_ATTEMPTS = 5
export const WEAK_EASE = 1.8
export const WEAK_RATING = 2

// A topic with a handful of answers can read 0% or 100% by luck. Smoothing
// toward 50% keeps a single wrong answer from becoming a "weak spot" and a
// single right one from becoming a "strength".
export const PRIOR_ACCURACY = 0.5
export const PRIOR_STRENGTH = 4
// Priority: how much fixing this topic is worth per minute of study.
export const PRIORITY_HALF_LIFE_DAYS = 14
export const PRIORITY_RECENCY_FLOOR = 0.4
export const PRIORITY_EVIDENCE_TARGET = 8
export const HIGH_YIELD_WEIGHT = 1.25
// Below this smoothed accuracy a topic is worth coaching even at 3 answers.
export const EARLY_WEAK_ATTEMPTS = 3
export const EARLY_WEAK_ACCURACY = 0.5

export function topicKey(item) {
  const subject = (item?.subject || 'General').trim() || 'General'
  const topic = (item?.topic || subject).trim() || subject
  const exam = (item?.exam || '').trim()
  return `${subject}|||${topic}|||${exam}`
}

export function parseKey(key) {
  const [subject, topic, exam] = String(key).split('|||')
  return { subject, topic, exam: exam || null }
}

function ageDays(iso, now) {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 0
  return Math.max(0, (now.getTime() - t) / 86400000)
}

// Recency-weighted accuracy: recent attempts matter more (half-life ~30 days).
export function weightedAccuracy(attempts, now = new Date()) {
  if (!attempts?.length) return { accuracy: 0, confidence: 0, attempts: 0 }
  let weightSum = 0
  let correctSum = 0
  for (const a of attempts) {
    const w = 0.5 ** (ageDays(a.created_at, now) / 30)
    weightSum += w
    if (a.is_correct) correctSum += w
  }
  const accuracy = weightSum ? correctSum / weightSum : 0
  return {
    accuracy,
    confidence: Math.round(accuracy * 100),
    attempts: attempts.length,
  }
}

// Bayesian-smoothed accuracy plus the timestamp of the latest attempt, which
// the priority score uses for recency.
export function smoothedAccuracy(attempts, now = new Date()) {
  let weightSum = 0
  let correctSum = 0
  let latestAt = null
  for (const a of attempts || []) {
    const w = 0.5 ** (ageDays(a.created_at, now) / 30)
    weightSum += w
    if (a.is_correct) correctSum += w
    const t = new Date(a.created_at).getTime()
    if (!Number.isNaN(t) && (latestAt === null || t > latestAt)) latestAt = t
  }
  const smoothed = (correctSum + PRIOR_ACCURACY * PRIOR_STRENGTH) / (weightSum + PRIOR_STRENGTH)
  return {
    smoothed,
    percent: Math.round(smoothed * 100),
    latestAt: latestAt === null ? null : new Date(latestAt).toISOString(),
  }
}

// Priority = weakness x evidence volume x recency x high-yield weight.
// It answers "which topic buys the most marks per minute right now", which is
// what the coach orders the list by and what Sprint Mode maximises.
export function priorityScore({ accuracy, attempts, latestAt, highYield = false }, now = new Date()) {
  const weakness = Math.max(0, Math.min(1, 1 - Number(accuracy) / 100))
  const evidence = Math.max(0, Math.min(1, Number(attempts) / PRIORITY_EVIDENCE_TARGET))
  const days = latestAt ? ageDays(latestAt, now) : 999
  const recency = Math.max(PRIORITY_RECENCY_FLOOR, 0.5 ** (days / PRIORITY_HALF_LIFE_DAYS))
  const weight = highYield ? HIGH_YIELD_WEIGHT : 1
  return Number((weakness * evidence * recency * weight).toFixed(3))
}

function primaryAttempt(attempts = []) {
  let latest = null
  for (const a of attempts) {
    const t = new Date(a.created_at).getTime()
    if (Number.isNaN(t)) continue
    if (!latest || t > new Date(latest.created_at).getTime()) latest = a
  }
  return latest || attempts[0] || null
}

export function computeWeakSpots({ attempts = [], cards = [], reviews = [], now = new Date() } = {}) {
  const byKey = new Map()
  const entry = (key) => {
    if (!byKey.has(key)) byKey.set(key, { attempts: [], cards: [] })
    return byKey.get(key)
  }

  for (const a of attempts) entry(topicKey(a)).attempts.push(a)
  for (const c of cards) entry(topicKey(c)).cards.push(c)

  const due = cards.filter((c) => {
    if (!c.next_review_at) return true
    const t = new Date(c.next_review_at).getTime()
    return Number.isNaN(t) || t <= now.getTime()
  })
  const dueCards = due.length
  // Voice mode's "due flashcards" needs the cards themselves, not just a count.
  const dueCardItems = due.slice(0, 20).map((c) => ({
    id: c.id || null,
    front: c.front || null,
    back: c.back || null,
    subject: c.subject || 'General',
    topic: c.topic || c.subject || 'General',
  }))

  const coldStart = attempts.length < MIN_ATTEMPTS && reviews.length < MIN_ATTEMPTS

  const scored = []
  for (const [key, group] of byKey) {
    const { accuracy, confidence, attempts: n } = weightedAccuracy(group.attempts, now)
    const smoothed = smoothedAccuracy(group.attempts, now)
    const weakCards = group.cards.filter(
      (c) => (c.ease_factor ?? 2.5) < WEAK_EASE && (c.interval_days ?? 0) < 1,
    ).length
    // A card counts as "struggling" when it keeps coming back quickly: either
    // the learner rated it low at least twice, or it has been reviewed twice
    // and still never graduated out of repetition zero.
    const struggling = group.cards.filter(
      (c) => (c.low_rating_count ?? 0) >= 2
        || ((c.review_count ?? 0) >= 2 && (c.repetitions ?? 0) === 0),
    ).length
    const isWeak = !coldStart && (
      (n >= MIN_ATTEMPTS && accuracy < WEAK_ACCURACY) ||
      (n >= EARLY_WEAK_ATTEMPTS && smoothed.smoothed < EARLY_WEAK_ACCURACY) ||
      weakCards >= 2 ||
      struggling >= 2
    )
    const isStrong = n >= MIN_ATTEMPTS && accuracy >= STRONG_ACCURACY
    const primary = primaryAttempt(group.attempts)
    const highYield = group.attempts.some((a) => a.high_yield === true || a.high_yield === 'true')
    const mastery = smoothed.percent
    scored.push({
      ...parseKey(key),
      attempts: n,
      accuracy: Math.round(accuracy * 100),
      confidence,
      mastery,
      priority: priorityScore({ accuracy: mastery, attempts: n, latestAt: smoothed.latestAt, highYield }, now),
      highYield,
      source: primary?.source || null,
      documentId: primary?.document_id || primary?.documentId || null,
      lastAttemptAt: smoothed.latestAt,
      weakCards,
      struggling,
      isWeak,
      isStrong,
    })
  }

  const byPriority = (a, b) => b.priority - a.priority || a.mastery - b.mastery || b.attempts - a.attempts
  const weak = scored
    .filter((s) => s.isWeak)
    .sort(byPriority)
    .slice(0, 5)
  const strengths = scored
    .filter((s) => s.isStrong)
    .sort((a, b) => b.accuracy - a.accuracy)
    .slice(0, 3)

  return {
    weak,
    strengths,
    // Everything with evidence, strongest priority first — the coach panel's
    // bars and Sprint Mode both read from this.
    topics: [...scored].sort(byPriority).slice(0, 12),
    dueCards,
    dueCardItems,
    coldStart,
    totalAttempts: attempts.length,
    totalReviews: reviews.length,
    thresholds: { weakAccuracy: WEAK_ACCURACY, minAttempts: MIN_ATTEMPTS, weakEase: WEAK_EASE },
  }
}

// Short prompt fragment injected into voice chat so Drilly targets weak spots.
export function weakSpotsPromptFragment(weakSpots) {
  const weak = weakSpots?.weak || []
  if (!weak.length) return ''
  const list = weak
    .map((w) => `${w.topic} (${w.subject}, ${w.accuracy}% correct over ${w.attempts} attempts)`)
    .join('; ')
  return `\n\nThe student's weakest areas are: ${list}. Start by briefly naming one, then ask ONE short practice question on it. After each answer, explain in one or two spoken sentences and move to the next weak area.`
}
