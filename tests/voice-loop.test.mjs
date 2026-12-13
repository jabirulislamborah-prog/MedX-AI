// The voice route must never depend on the browser to say what a learner is
// weak at. These tests drive the real snapshot + prompt fragment with seeded
// history and assert the spoken prompt names the seeded weak topic.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const { loadCoachSnapshot } = await import(
  pathToFileURL(path.join(process.cwd(), 'lib/coach/snapshot.js')).href
)
const { weakSpotsPromptFragment, computeWeakSpots } = await import(
  pathToFileURL(path.join(process.cwd(), 'lib/study/weak-spots.js')).href
)

const NOW = new Date('2026-11-21T12:00:00.000Z')
const daysAgo = (days) => new Date(NOW.getTime() - days * 86400000).toISOString()

// Same chainable stand-in the coach tests use, plus the columns this feature
// reads (flashcard front/back, per-card reviews).
function makeDb(seed) {
  function from(name) {
    const filters = {}
    const matching = () => (seed[name] || []).filter(
      (row) => Object.entries(filters).every(([field, value]) => row[field] === value),
    )
    const settle = () => ({ data: matching(), error: null })
    const builder = {
      select: () => builder,
      eq(field, value) { filters[field] = value; return builder },
      order: () => builder,
      limit: () => builder,
      then(resolve, reject) { return Promise.resolve(settle()).then(resolve, reject) },
      maybeSingle: async () => ({ data: matching()[0] || null, error: null }),
      single: async () => ({ data: matching()[0] || null, error: null }),
    }
    return builder
  }
  return { from }
}

const USER = 'user-voice'

function seed() {
  const attempts = []
  const questions = []
  for (let i = 0; i < 8; i += 1) {
    questions.push({ id: `renal-${i}`, user_id: USER, subject: 'Pathology', topic: 'Renal', exam: 'usmle', document_id: null })
    attempts.push({
      user_id: USER, question_id: `renal-${i}`, is_correct: i < 2,
      time_taken_ms: 3000, created_at: daysAgo(i + 1),
    })
    questions.push({ id: `limb-${i}`, user_id: USER, subject: 'Anatomy', topic: 'Upper Limb', exam: 'usmle', document_id: null })
    attempts.push({
      user_id: USER, question_id: `limb-${i}`, is_correct: i < 7,
      time_taken_ms: 3000, created_at: daysAgo(i + 1),
    })
  }
  const cards = [
    { id: 'card-1', user_id: USER, document_id: null, front_text: 'What causes nephrotic oedema?', back_text: 'Low oncotic pressure.', ease_factor: 1.5, interval_days: 0.2, repetitions: 0, next_review_at: daysAgo(1) },
    { id: 'card-2', user_id: USER, document_id: null, front_text: 'Define nephritic syndrome.', back_text: 'Haematuria with RBC casts.', ease_factor: 1.5, interval_days: 0.2, repetitions: 0, next_review_at: daysAgo(1) },
    { id: 'card-3', user_id: USER, document_id: null, front_text: 'Future card', back_text: 'Not due', ease_factor: 2.5, interval_days: 5, repetitions: 2, next_review_at: new Date(NOW.getTime() + 5 * 86400000).toISOString() },
  ]
  const reviews = [
    { user_id: USER, flashcard_id: 'card-1', rating: 1, created_at: daysAgo(2) },
    { user_id: USER, flashcard_id: 'card-1', rating: 1, created_at: daysAgo(1) },
    { user_id: USER, flashcard_id: 'card-2', rating: 2, created_at: daysAgo(2) },
    { user_id: USER, flashcard_id: 'card-2', rating: 1, created_at: daysAgo(1) },
    { user_id: USER, flashcard_id: 'card-3', rating: 4, created_at: daysAgo(3) },
  ]
  return {
    profiles: [{ id: USER, plan: 'free', exam_target: 'USMLE Step 1', streak_days: 3 }],
    study_attempts: [],
    qbank_attempts: attempts,
    qbank_questions: questions,
    lesson_progress: [],
    flashcards: cards,
    flashcard_reviews: reviews,
  }
}

test('the snapshot reads the live flashcards columns and no phantom review_count', async () => {
  const snapshot = await loadCoachSnapshot(makeDb(seed()), USER, { now: NOW })
  assert.equal(snapshot.dueCards, 2)
  assert.equal(snapshot.dueCardItems.length, 2)
  assert.ok(snapshot.dueCardItems.every((card) => card.front && card.id))
  assert.ok(!snapshot.dueCardItems.some((card) => card.front === 'Future card'))
})

test('due cards carry the learner’s own front/back text', async () => {
  const snapshot = await loadCoachSnapshot(makeDb(seed()), USER, { now: NOW })
  const first = snapshot.dueCardItems.find((card) => card.id === 'card-1')
  assert.equal(first.front, 'What causes nephrotic oedema?')
  assert.equal(first.back, 'Low oncotic pressure.')
})

test('the seeded weak topic and strength both survive the snapshot', async () => {
  const snapshot = await loadCoachSnapshot(makeDb(seed()), USER, { now: NOW })
  assert.deepEqual(snapshot.weak.map((w) => w.topic).slice(0, 1), ['Renal'])
  assert.ok(snapshot.strengths.some((s) => s.topic === 'Upper Limb'))
})

test('the voice prompt fragment names the weak topic without any client input', async () => {
  const snapshot = await loadCoachSnapshot(makeDb(seed()), USER, { now: NOW })
  const fragment = weakSpotsPromptFragment(snapshot)
  assert.match(fragment, /weakest areas/i)
  assert.match(fragment, /Renal/)
  assert.match(fragment, /Pathology/)
  assert.match(fragment, /Renal \(Pathology, \d+% correct over 8 attempts\)/)
})

test('a learner with no weak topics yields no fragment at all', () => {
  const empty = computeWeakSpots({
    attempts: Array.from({ length: 6 }, () => ({ subject: 'A', topic: 'B', is_correct: true, created_at: daysAgo(1) })),
    cards: [], reviews: [], now: NOW,
  })
  assert.equal(weakSpotsPromptFragment(empty), '')
})

test('cards rated low twice count as weak even with no stored review_count', async () => {
  const snapshot = await loadCoachSnapshot(makeDb(seed()), USER, { now: NOW })
  const general = snapshot.topics.find((t) => t.subject === 'General')
  assert.ok(general, 'card-derived topics should appear')
  assert.equal(general.struggling > 0, true)
})
