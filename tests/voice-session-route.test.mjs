// Drives the real /api/voice/session route against a stubbed database so the
// session row, the server-derived topics and the degraded paths are all
// exercised without needing a live Supabase project.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const route = await import(pathToFileURL(path.join(process.cwd(), 'app/api/voice/session/route.js')).href)
const deps = await import('./support/stubs/app-deps.mjs')

const USER = 'voice-user'
const OTHER = 'someone-else'
const SESSION_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_SESSION_ID = '22222222-2222-4222-8222-222222222222'
const now = Date.now()
const daysAgo = (days) => new Date(now - days * 86400000).toISOString()

function seedWorld() {
  const questions = []
  const attempts = []
  for (let i = 0; i < 8; i += 1) {
    questions.push({ id: `q-renal-${i}`, user_id: USER, subject: 'Pathology', topic: 'Renal', exam: 'usmle' })
    attempts.push({ user_id: USER, question_id: `q-renal-${i}`, is_correct: i < 2, created_at: daysAgo(i + 1) })
    questions.push({ id: `q-limb-${i}`, user_id: USER, subject: 'Anatomy', topic: 'Upper Limb', exam: 'usmle' })
    attempts.push({ user_id: USER, question_id: `q-limb-${i}`, is_correct: i < 7, created_at: daysAgo(i + 1) })
  }
  deps.__seed('profiles', [{ id: USER, plan: 'free' }])
  deps.__seed('study_attempts', [])
  deps.__seed('qbank_attempts', attempts)
  deps.__seed('qbank_questions', questions)
  deps.__seed('lesson_progress', [])
  deps.__seed('flashcards', [
    { id: 'card-1', user_id: USER, front_text: 'What causes nephrotic oedema?', back_text: 'Low oncotic pressure.', ease_factor: 1.5, interval_days: 0.2, repetitions: 0, next_review_at: daysAgo(1) },
    { id: 'card-2', user_id: USER, front_text: 'Define nephritic syndrome.', back_text: 'Haematuria with RBC casts.', ease_factor: 1.5, interval_days: 0.2, repetitions: 0, next_review_at: daysAgo(1) },
    { id: 'card-future', user_id: USER, front_text: 'Not due yet', back_text: 'Later.', ease_factor: 2.5, interval_days: 5, repetitions: 2, next_review_at: new Date(now + 5 * 86400000).toISOString() },
  ])
  deps.__seed('flashcard_reviews', [
    { user_id: USER, flashcard_id: 'card-1', rating: 1, created_at: daysAgo(2) },
    { user_id: USER, flashcard_id: 'card-1', rating: 1, created_at: daysAgo(1) },
  ])
  deps.__seed('voice_sessions', [
    { id:OTHER_SESSION_ID, user_id: OTHER, mode: 'weak_spots', topics: [], created_at: daysAgo(1) },
  ])
}

function post(body, user = { id: USER }) {
  deps.__setUser(user)
  return route.POST(new Request('http://localhost/api/voice/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
}

function patch(body, user = { id: USER }) {
  deps.__setUser(user)
  return route.PATCH(new Request('http://localhost/api/voice/session', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
}

test('starting a session requires a signed-in user', async () => {
  seedWorld()
  const res = await post({ mode: 'weak_spots' }, null)
  assert.equal(res.status, 401)
})

test('a session is bound to the server-derived weak topics and persisted', async () => {
  seedWorld()
  const res = await post({ mode: 'weak_spots' })
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(body.degraded, false)
  assert.ok(body.session_id, 'a session row should be created')
  assert.equal(body.topics[0].topic, 'Renal')
  assert.equal(body.topics[0].subject, 'Pathology')
  const saved = deps.__table('voice_sessions').find((row) => row.id === body.session_id)
  assert.equal(saved.user_id, USER)
  assert.equal(saved.mode, 'weak_spots')
  assert.equal(saved.topics[0].topic, 'Renal')
})

test('a client-supplied topic list cannot override real history', async () => {
  seedWorld()
  const res = await post({ mode: 'weak_spots', topics: [{ subject: 'Fake', topic: 'Invented' }] })
  const body = await res.json()
  assert.equal(body.topics[0].topic, 'Renal')
  assert.ok(!body.topics.some((t) => t.topic === 'Invented'))
})

test('due-card mode returns the actual due cards, not a count', async () => {
  seedWorld()
  const res = await post({ mode: 'due_cards' })
  const body = await res.json()
  assert.deepEqual(body.due_cards.map((c) => c.id).sort(), ['card-1', 'card-2'])
  assert.equal(body.due_cards[0].front.length > 0, true)
  assert.equal(body.due_cards[0].back.length > 0, true)
  assert.equal(body.due_cards_available, 2)
})

test('a missing session table degrades instead of failing the session', async () => {
  seedWorld()
  deps.__failTable('voice_sessions')
  const res = await post({ mode: 'weak_spots' })
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(body.degraded, true)
  assert.equal(body.session_id, null)
  assert.equal(body.topics[0].topic, 'Renal', 'topics still work without the table')
})

test('ending a session stores the spoken summary', async () => {
  seedWorld()
  const started = await (await post({ mode: 'weak_spots' })).json()
  const res = await patch({ session_id: started.session_id, summary: 'Renal again tomorrow.', turn_count: 4 })
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(body.ended, true)
  assert.equal(body.session.summary, 'Renal again tomorrow.')
  assert.equal(body.session.turn_count, 4)
  assert.ok(body.session.ended_at)
  const saved = deps.__table('voice_sessions').find((row) => row.id === started.session_id)
  assert.equal(saved.summary, 'Renal again tomorrow.')
})

test('another learner’s session can never be ended or read back as saved', async () => {
  seedWorld()
  const res = await patch({ session_id: OTHER_SESSION_ID, summary: 'hijacked' })
  assert.equal(res.status, 404)
  assert.equal((await res.json()).ended, false)
  const untouched = deps.__table('voice_sessions').find((row) => row.id === OTHER_SESSION_ID)
  assert.equal(untouched.summary, undefined)
})

test('a database failure while ending reports 503, never a saved session', async () => {
  seedWorld()
  deps.__failTable('voice_sessions')
  const res = await patch({ session_id: SESSION_ID, summary: 'x' })
  assert.equal(res.status, 503)
  assert.equal((await res.json()).ended, false)
})

test('malformed session ids and summaries are rejected', async () => {
  seedWorld()
  assert.equal((await patch({ session_id: 'not-a-uuid' })).status, 400)
  assert.equal((await patch({ session_id: SESSION_ID, summary: 'x'.repeat(2001) })).status, 400)
  assert.equal((await patch({ session_id: SESSION_ID, turn_count: -1 })).status, 400)
  assert.equal((await patch({ session_id: SESSION_ID, turn_count: 2.5 })).status, 400)
})
