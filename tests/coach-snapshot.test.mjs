// The coach snapshot is the only place attempts from every source are joined.
// Its jobs: read only the session user's rows, keep working before migration
// 010 exists, and still name one thing to study when history is empty.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const MODULE = path.join(process.cwd(), 'lib/coach/snapshot.js')
const { loadCoachSnapshot } = await import(pathToFileURL(MODULE).href)

const NOW = new Date('2026-11-21T12:00:00.000Z')
const daysAgo = (days) => new Date(NOW.getTime() - days * 86400000).toISOString()

// Minimal chainable stand-in for the Supabase query builder. It honours the
// .eq() filters the snapshot sets, so a leaked query would actually surface
// another user's rows and fail these tests.
function makeDb(seed, { errors = [] } = {}) {
  const seen = []
  function from(name) {
    const filters = {}
    seen.push({ table: name, filters })
    const matching = () => (seed[name] || []).filter(
      (row) => Object.entries(filters).every(([field, value]) => row[field] === value),
    )
    const settle = () => (errors.includes(name)
      ? { data: null, error: { message: `relation "${name}" does not exist` } }
      : { data: matching(), error: null })
    const builder = {
      select: () => builder,
      eq(field, value) { filters[field] = value; return builder },
      order: () => builder,
      limit: () => builder,
      then(resolve, reject) { return Promise.resolve(settle()).then(resolve, reject) },
      maybeSingle: async () => (errors.includes(name) ? { data: null, error: { message: 'missing' } } : { data: matching()[0] || null, error: null }),
      single: async () => (errors.includes(name) ? { data: null, error: { message: 'missing' } } : { data: matching()[0] || null, error: null }),
    }
    return builder
  }
  return { from, seen }
}

const emptyTables = {
  qbank_attempts: [],
  qbank_questions: [],
  lesson_progress: [],
  flashcards: [],
  flashcard_reviews: [],
}

function twoUserSeed() {
  return {
    ...emptyTables,
    profiles: [{ id: 'user-a', plan: 'free', exam_target: 'USMLE Step 1', streak_days: 2 }],
    study_attempts: [
      ...Array.from({ length: 6 }, (_, index) => ({
        user_id: 'user-a',
        source: 'general',
        subject: 'Pathology',
        topic: 'Neoplasia',
        exam: 'usmle',
        question_key: `general-${index}`,
        is_correct: false,
        high_yield: false,
        created_at: daysAgo(index),
      })),
      ...Array.from({ length: 6 }, (_, index) => ({
        user_id: 'user-b',
        source: 'general',
        subject: 'Surgery',
        topic: 'Trauma',
        exam: 'plab',
        question_key: `b-${index}`,
        is_correct: true,
        high_yield: false,
        created_at: daysAgo(index),
      })),
    ],
  }
}

test('a snapshot contains only the session user\'s history', async () => {
  const db = makeDb(twoUserSeed(), { errors: [] })
  const snapshot = await loadCoachSnapshot(db, 'user-a', { now: NOW })

  assert.equal(snapshot.totalAttempts, 6)
  assert.equal(snapshot.weak[0].topic, 'Neoplasia')
  assert.equal(snapshot.weak.some((topic) => topic.topic === 'Trauma'), false, 'another user\'s topic leaked in')
  assert.equal(snapshot.recentMisses.every((miss) => miss.subject === 'Pathology'), true)
  assert.equal(snapshot.nextAction.kind, 'drill')
  assert.equal(snapshot.nextAction.label, 'Drill Neoplasia')
  assert.match(snapshot.nextAction.href, /source=general/)
  assert.match(snapshot.nextAction.href, /topic=Neoplasia/)

  // Every table query was filtered on the session user, never a client value.
  for (const query of db.seen.filter((entry) => entry.table !== 'profiles')) {
    assert.equal(query.filters.user_id, 'user-a', `${query.table} was not user-scoped`)
  }
})

test('before migration 010 the legacy attempt tables still feed the coach', async () => {
  const seed = {
    ...emptyTables,
    profiles: [],
    study_attempts: [],
    qbank_attempts: [{ user_id: 'user-a', question_id: 'q1', is_correct: false, created_at: daysAgo(1) }],
    qbank_questions: [{
      id: 'q1', user_id: 'user-a', subject: 'Medicine', topic: 'Cardiology', exam: 'usmle', high_yield: true, document_id: 'doc-9',
    }],
  }
  const snapshot = await loadCoachSnapshot(makeDb(seed, { errors: ['study_attempts'] }), 'user-a', { now: NOW })
  assert.equal(snapshot.totalAttempts, 1)
  assert.equal(snapshot.nextAction.kind, 'revisit')
  assert.equal(snapshot.nextAction.href, '/qbank?source=materials&doc=doc-9')
})

test('a table error is logged and tolerated, not thrown at the page', async () => {
  const db = makeDb(twoUserSeed(), { errors: ['study_attempts', 'flashcards'] })
  const snapshot = await loadCoachSnapshot(db, 'user-a', { now: NOW })
  assert.equal(snapshot.totalAttempts, 0)
  assert.equal(snapshot.dueCards, 0)
  assert.equal(snapshot.hasData, false)
})

test('no history still names the highest-yield opening topic for the exam', async () => {
  const seed = { ...emptyTables, profiles: [{ id: 'user-a', plan: 'free', exam_target: 'NEET PG' }], study_attempts: [] }
  const questions = [
    { id: 1, subject: 'Anatomy', topic: 'Upper Limb', exam: 'NEET' },
    { id: 2, subject: 'Anatomy', topic: 'Upper Limb', exam: 'NEET' },
    { id: 3, subject: 'Pathology', topic: 'Neoplasia', exam: 'usMLE' },
  ]
  const snapshot = await loadCoachSnapshot(makeDb(seed), 'user-a', { now: NOW, qbankQuestions: questions })
  assert.equal(snapshot.nextAction.kind, 'start')
  assert.equal(snapshot.nextAction.label, 'Start with Upper Limb')
  assert.equal(snapshot.examTarget, 'NEET PG')
})

test('due flashcards are counted and recommended before any scored history', async () => {
  const seed = {
    ...emptyTables,
    profiles: [],
    study_attempts: [],
    flashcards: Array.from({ length: 6 }, (_, index) => ({
      user_id: 'user-a',
      document_id: 'doc-1',
      ease_factor: 2.5,
      interval_days: 3,
      repetitions: 1,
      review_count: 1,
      next_review_at: daysAgo(1),
      documents: { subject: 'Physiology' },
    })),
    flashcard_reviews: [],
  }
  const snapshot = await loadCoachSnapshot(makeDb(seed), 'user-a', { now: NOW })
  assert.equal(snapshot.dueCards, 6)
  assert.equal(snapshot.nextAction.kind, 'flashcards')
  assert.equal(snapshot.nextAction.href, '/flashcards?source=materials')
})
