// FMGE mock paper: pure, deterministic logic shared by the mock API and tests.
//
// The FMGE is 300 one-mark, single-best-answer questions with no negative
// marking, sat as two timed parts; a candidate needs 150/300 to qualify. A
// paper is rebuilt from its seed, so the server can grade a submission without
// ever trusting a stored answer key sent back by the browser.

export const PAPER_SIZE = 300
export const MINUTES_PER_QUESTION = 1
export const PASS_RATIO = 0.5

// FNV-1a: turns the seed string into a 32-bit state for the PRNG below.
function hashSeed(seed) {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

// mulberry32: small, fast, and reproducible for a given seed.
function seededRandom(seed) {
  let state = hashSeed(seed)
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function isValidSeed(seed) {
  return typeof seed === 'string' && /^[a-z0-9]{8,32}$/.test(seed)
}

export function passLineFor(size) {
  return Math.ceil(size * PASS_RATIO)
}

// Picks `size` questions from the pool, in a seed-determined order. The pool
// is sorted by id first so the same seed always yields the same paper, even if
// the bank files are reordered later.
export function buildPaper(pool, seed, size = PAPER_SIZE) {
  if (!isValidSeed(seed)) throw new Error('Invalid paper seed')
  const random = seededRandom(seed)
  const ids = [...pool].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids.slice(0, Math.min(size, ids.length))
}

// Grades a submission against the paper rebuilt from `seed`. Unanswered
// questions score zero; there is no negative marking.
export function gradePaper(pool, seed, answers, size = PAPER_SIZE) {
  const paper = buildPaper(pool, seed, size)
  const bySubject = new Map()
  const review = []
  let correct = 0
  let unanswered = 0

  for (const question of paper) {
    const selected = typeof answers?.[question.id] === 'string'
      ? answers[question.id].trim().toLowerCase()
      : ''
    const answered = question.options.some((option) => option.id === selected)
    const isCorrect = answered && selected === question.correct
    if (!answered) unanswered += 1
    if (isCorrect) correct += 1

    const bucket = bySubject.get(question.subject) || { subject: question.subject, total: 0, correct: 0 }
    bucket.total += 1
    if (isCorrect) bucket.correct += 1
    bySubject.set(question.subject, bucket)

    review.push({
      id: question.id,
      subject: question.subject,
      topic: question.topic,
      question: question.question,
      options: question.options,
      selected: answered ? selected : null,
      correct: question.correct,
      isCorrect,
      explanation: question.explanation,
    })
  }

  const total = paper.length
  const passLine = passLineFor(total)
  return {
    total,
    correct,
    unanswered,
    passLine,
    passed: correct >= passLine,
    bySubject: [...bySubject.values()].sort((a, b) => b.total - a.total),
    review,
    paper: paper.map((question) => question.id),
  }
}

// What the browser is allowed to see before submitting: no key, no explanation.
export function publicPaper(pool, seed, size = PAPER_SIZE) {
  return buildPaper(pool, seed, size).map((question) => ({
    id: question.id,
    subject: question.subject,
    topic: question.topic,
    question: question.question,
    options: question.options,
  }))
}
