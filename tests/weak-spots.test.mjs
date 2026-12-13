// The weak-spot engine decides what Drilly talks about. These tests pin the
// plan's thresholds, the recency weighting, and the cold-start fallback.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const { computeWeakSpots, weightedAccuracy, weakSpotsPromptFragment, WEAK_ACCURACY, MIN_ATTEMPTS } = await import(
  pathToFileURL(path.join(process.cwd(), 'lib/study/weak-spots.js')).href
)

const NOW = new Date('2026-11-21T12:00:00.000Z')
const day = (n) => new Date(NOW.getTime() - n * 86400000).toISOString()

const attemptsFor = (subject, topic, total, correct, ageDays = 1) => Array.from({ length: total }, (_, i) => ({
  subject, topic, exam: 'usmle', is_correct: i < correct, created_at: day(ageDays),
}))

test('the weak-spot threshold matches the plan (under 60% after 5 attempts)', () => {
  assert.equal(WEAK_ACCURACY, 0.6)
  assert.equal(MIN_ATTEMPTS, 5)
})

test('a topic answered wrongly at least 5 times is a weak spot', () => {
  const result = computeWeakSpots({
    attempts: [...attemptsFor('Pathology', 'Renal', 10, 4), ...attemptsFor('Anatomy', 'Upper Limb', 10, 9)],
    cards: [], reviews: [], now: NOW,
  })
  assert.deepEqual(result.weak.map((w) => w.topic), ['Renal'])
  assert.equal(result.weak[0].accuracy, 40)
  assert.deepEqual(result.strengths.map((s) => s.topic), ['Upper Limb'])
})

test('a topic with fewer than 5 attempts is never called weak', () => {
  const result = computeWeakSpots({ attempts: attemptsFor('Medicine', 'Cardiology', 4, 0), cards: [], reviews: [], now: NOW })
  assert.equal(result.weak.length, 0)
  assert.equal(result.coldStart, true)
})

test('cold start is reported when there is almost no history', () => {
  const result = computeWeakSpots({ attempts: [], cards: [], reviews: [], now: NOW })
  assert.equal(result.coldStart, true)
  assert.equal(result.weak.length, 0)
  assert.equal(result.dueCards, 0)
})

test('due cards are counted and the prompt fragment is empty without weak spots', () => {
  const cards = [
    { subject: 'Surgery', topic: 'Surgery', next_review_at: day(2) },
    { subject: 'Surgery', topic: 'Surgery', next_review_at: new Date(NOW.getTime() + 86400000).toISOString() },
  ]
  const result = computeWeakSpots({ attempts: [], cards, reviews: [], now: NOW })
  assert.equal(result.dueCards, 1)
  assert.equal(weakSpotsPromptFragment(result), '')
})

test('recent attempts weigh more than older ones', () => {
  const recentWrong = [
    { is_correct: false, created_at: day(1) },
    { is_correct: true, created_at: day(120) },
  ]
  const { accuracy } = weightedAccuracy(recentWrong, NOW)
  assert.ok(accuracy < 0.5, `expected recent failure to dominate, got ${accuracy}`)
})

test('struggling flashcards make a topic weak without QBank attempts', () => {
  const cards = Array.from({ length: 3 }, () => ({
    subject: 'Pharmacology', topic: 'Pharmacology',
    ease_factor: 1.5, interval_days: 0.2, repetitions: 0, review_count: 3,
    next_review_at: day(1),
  }))
  const reviews = Array.from({ length: 5 }, () => ({ rating: 1, created_at: day(1) }))
  const result = computeWeakSpots({ attempts: [], cards, reviews, now: NOW })
  assert.equal(result.coldStart, false)
  assert.equal(result.weak.length, 1)
  assert.equal(result.weak[0].subject, 'Pharmacology')
})

test('the voice prompt names the weakest topics, capped at the top 5', () => {
  const subjects = ['A', 'B', 'C', 'D', 'E', 'F']
  const attempts = subjects.flatMap((s) => attemptsFor(s, `${s}-topic`, 6, 1))
  const result = computeWeakSpots({ attempts, cards: [], reviews: [], now: NOW })
  assert.equal(result.weak.length, 5)
  const fragment = weakSpotsPromptFragment(result)
  assert.match(fragment, /weakest areas/)
  assert.equal(subjects.filter((s) => fragment.includes(`${s}-topic`)).length, 5)
})
