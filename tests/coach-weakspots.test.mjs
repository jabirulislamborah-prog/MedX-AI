// The weak-spot engine is what Drilly remembers with: smoothed accuracy so one
// answer cannot invent a weak spot, and a priority order that puts the topic
// worth the most marks per minute first.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const MODULE = path.join(process.cwd(), 'lib/study/weak-spots.js')
const { computeWeakSpots, priorityScore, smoothedAccuracy, weightedAccuracy } = await import(pathToFileURL(MODULE).href)

const NOW = new Date('2026-11-21T12:00:00.000Z')
const daysAgo = (days) => new Date(NOW.getTime() - days * 86400000).toISOString()

const reviews = (count) => Array.from({ length: count }, () => ({ rating: 3, created_at: daysAgo(1) }))

function attemptsFor({ subject = 'Pathology', topic = 'Neoplasia', total, correct, source = 'general', highYield = false, age = 0 }) {
  return Array.from({ length: total }, (_, index) => ({
    subject,
    topic,
    exam: 'usmle',
    source,
    high_yield: highYield,
    is_correct: index < correct,
    created_at: daysAgo(age),
  }))
}

test('a single answer cannot read as 100% or 0%', () => {
  const right = smoothedAccuracy([{ is_correct: true, created_at: daysAgo(0) }], NOW)
  assert.ok(right.percent > 50 && right.percent < 100, `expected a smoothed value between 50 and 100, got ${right.percent}`)

  const wrong = smoothedAccuracy([{ is_correct: false, created_at: daysAgo(0) }], NOW)
  assert.ok(wrong.percent > 0 && wrong.percent < 50, `expected a smoothed value between 0 and 50, got ${wrong.percent}`)

  // With enough evidence the smoothing lets the real accuracy through.
  const strong = smoothedAccuracy(attemptsFor({ total: 20, correct: 20 }), NOW)
  assert.ok(strong.percent >= 90)
})

test('weighted accuracy still prefers recent answers', () => {
  const recent = weightedAccuracy([
    ...attemptsFor({ total: 4, correct: 4, age: 0 }),
    ...attemptsFor({ total: 4, correct: 0, age: 120 }),
  ], NOW)
  assert.ok(recent.accuracy > 0.8, `recent answers should dominate, got ${recent.accuracy}`)
})

test('a topic at 1/5 is weak and a topic at 5/5 is a strength', () => {
  const result = computeWeakSpots({
    attempts: [
      ...attemptsFor({ topic: 'Neoplasia', total: 5, correct: 1 }),
      ...attemptsFor({ subject: 'Physiology', topic: 'Renal', total: 5, correct: 5 }),
    ],
    reviews: reviews(5),
    now: NOW,
  })

  assert.equal(result.coldStart, false)
  assert.equal(result.weak.length, 1)
  assert.equal(result.weak[0].topic, 'Neoplasia')
  assert.ok(result.weak[0].mastery < 50)
  assert.ok(result.weak[0].priority > 0)
  assert.equal(result.strengths[0].topic, 'Renal')
})

test('priority puts a high-volume, high-yield, recent weakness first', () => {
  const result = computeWeakSpots({
    attempts: [
      ...attemptsFor({ topic: 'Hot', total: 8, correct: 1, highYield: true, age: 0 }),
      ...attemptsFor({ topic: 'Cold', total: 6, correct: 2, highYield: false, age: 40 }),
    ],
    reviews: reviews(5),
    now: NOW,
  })

  const hot = result.topics.find((topic) => topic.topic === 'Hot')
  const cold = result.topics.find((topic) => topic.topic === 'Cold')
  assert.ok(hot.priority > cold.priority, `expected Hot (${hot.priority}) to outrank Cold (${cold.priority})`)
  assert.equal(result.weak[0].topic, 'Hot')
  assert.equal(hot.highYield, true)
})

test('the priority formula is weakness x evidence x recency x yield', () => {
  const fresh = priorityScore({ accuracy: 30, attempts: 8, latestAt: daysAgo(0), highYield: true }, NOW)
  const stale = priorityScore({ accuracy: 30, attempts: 8, latestAt: daysAgo(365), highYield: true }, NOW)
  const plain = priorityScore({ accuracy: 30, attempts: 8, latestAt: daysAgo(0), highYield: false }, NOW)

  assert.equal(fresh, 0.875)
  assert.ok(stale < fresh, 'older evidence must score lower')
  assert.ok(Math.abs(stale - 0.35) < 0.001, `recency floor should hold, got ${stale}`)
  assert.ok(plain < fresh, 'high-yield material must weigh more')
})

test('early weakness needs three answers, not five', () => {
  const three = computeWeakSpots({ attempts: attemptsFor({ total: 3, correct: 0 }), reviews: reviews(5), now: NOW })
  assert.equal(three.weak.length, 1)
  assert.equal(three.weak[0].attempts, 3)

  const two = computeWeakSpots({ attempts: attemptsFor({ total: 2, correct: 0 }), reviews: reviews(5), now: NOW })
  assert.equal(two.weak.length, 0)
})

test('strengths are only claimed with enough evidence', () => {
  const four = computeWeakSpots({ attempts: attemptsFor({ total: 4, correct: 4 }), reviews: reviews(5), now: NOW })
  assert.equal(four.strengths.length, 0)

  const five = computeWeakSpots({ attempts: attemptsFor({ total: 5, correct: 5 }), reviews: reviews(5), now: NOW })
  assert.equal(five.strengths.length, 1)
})

test('cards that keep coming back make a weak topic even without answers', () => {
  const card = {
    subject: 'Pharmacology',
    topic: 'Pharmacology',
    ease_factor: 2.5,
    interval_days: 0,
    repetitions: 0,
    review_count: 3,
    next_review_at: daysAgo(1),
  }
  const result = computeWeakSpots({
    attempts: [],
    cards: [card, { ...card }],
    reviews: reviews(5),
    now: NOW,
  })
  assert.equal(result.weak.length, 1)
  assert.equal(result.weak[0].topic, 'Pharmacology')
  assert.ok(result.dueCards >= 2)
})

test('no history at all is a cold start, not a weak spot', () => {
  const result = computeWeakSpots({ attempts: attemptsFor({ total: 4, correct: 0 }), reviews: [], now: NOW })
  assert.equal(result.coldStart, true)
  assert.equal(result.weak.length, 0)
})
