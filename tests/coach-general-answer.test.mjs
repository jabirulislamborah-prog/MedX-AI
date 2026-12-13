// The bundled QBank ships its key to the browser, so this route is the only
// thing standing between a client claim and the coach's memory. These tests run
// the real route: grading must come from the stored key, the recorded user must
// be the session user, and a signed-out request must not write anything.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const ROUTE = path.join(process.cwd(), 'app/api/qbank/general/route.js')
const DATA = path.join(process.cwd(), 'lib/data/qbank.js')
const STUB = new URL('./support/stubs/app-deps.mjs', import.meta.url).href

const { POST } = await import(pathToFileURL(ROUTE).href)
const { QBANK_QUESTIONS } = await import(pathToFileURL(DATA).href)
const { rpcCalls, __setUser, __resetCoachDeps } = await import(STUB)

const BASE = 'http://localhost/api/qbank/general'
const question = QBANK_QUESTIONS.find((item) => item.topic && item.options.length >= 2)
const wrongOption = question.options.find((option) => option.id !== question.correct).id

async function answer(payload, user = { id: 'user-a' }) {
  __setUser(user)
  const response = await POST(new Request(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }))
  let body = {}
  try { body = await response.json() } catch { body = {} }
  return { status: response.status, body }
}

const recordCalls = () => rpcCalls.filter((call) => call.name === 'record_study_attempt')

test('a wrong answer is graded wrong even when the client claims otherwise', async () => {
  __resetCoachDeps()
  const result = await answer({
    question_id: question.id,
    selected_option_id: wrongOption,
    time_taken_ms: 4200,
    is_correct: true,
  })

  assert.equal(result.status, 200)
  assert.equal(result.body.is_correct, false)
  assert.equal(result.body.correct_option_id, question.correct)

  const recorded = recordCalls()
  assert.equal(recorded.length, 1)
  assert.equal(recorded[0].args.p_user_id, 'user-a')
  assert.equal(recorded[0].args.p_source, 'general')
  assert.equal(recorded[0].args.p_is_correct, false)
  assert.equal(recorded[0].args.p_question_key, `general-${question.id}`)
  assert.equal(recorded[0].args.p_topic, question.topic)
  assert.equal(recorded[0].args.p_time_taken_ms, 4200)
})

test('a correct answer is graded correct and carries the explanation', async () => {
  __resetCoachDeps()
  const result = await answer({ question_id: question.id, selected_option_id: question.correct })

  assert.equal(result.status, 200)
  assert.equal(result.body.is_correct, true)
  assert.equal(result.body.explanation, question.explanation)
  assert.equal(recordCalls().length, 1)
  assert.equal(recordCalls()[0].args.p_is_correct, true)
})

test('the attempt is always recorded against the signed-in user', async () => {
  __resetCoachDeps()
  const result = await answer(
    { question_id: question.id, selected_option_id: question.correct, user_id: 'someone-else' },
    { id: 'user-b' },
  )
  assert.equal(result.status, 200)
  assert.equal(recordCalls()[0].args.p_user_id, 'user-b')
})

test('an unknown option or question is refused and writes nothing', async () => {
  __resetCoachDeps()
  const badOption = await answer({ question_id: question.id, selected_option_id: 'zzz' })
  assert.equal(badOption.status, 400)

  const badQuestion = await answer({ question_id: 999999, selected_option_id: question.correct })
  assert.equal(badQuestion.status, 404)

  assert.equal(recordCalls().length, 0, 'a refused answer must not be remembered')
})

test('invalid input is rejected before touching the database', async () => {
  __resetCoachDeps()
  for (const payload of [
    {},
    { question_id: 'abc', selected_option_id: question.correct },
    { question_id: question.id, selected_option_id: '' },
    { question_id: question.id, selected_option_id: question.correct, time_taken_ms: 900000 },
  ]) {
    const result = await answer(payload)
    assert.equal(result.status, 400, `expected 400 for ${JSON.stringify(payload)}`)
  }
  assert.equal(recordCalls().length, 0)
})

test('a signed-out request is unauthorized and records nothing', async () => {
  __resetCoachDeps()
  const result = await answer({ question_id: question.id, selected_option_id: question.correct }, null)
  assert.equal(result.status, 401)
  assert.equal(recordCalls().length, 0)
})
