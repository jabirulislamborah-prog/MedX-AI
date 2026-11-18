// The FMGE Microbiology bank joins the three existing banks: same shape, same
// endpoints, key graded server-side and never shipped with a practice set.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

process.env.CURATED_TEXT_LIBRARY_REVIEWED = 'true'

const ROUTE = path.join(process.cwd(), 'app/api/curated-text/route.js')
const DATA = path.join(process.cwd(), 'lib/data/extracted/qbank/microbiology-pyq.json')
const { GET, POST } = await import(pathToFileURL(ROUTE).href)
const BASE = 'http://localhost/api/curated-text'
const SUBJECT = 'Microbiology PYQ'

const stored = JSON.parse(await readFile(DATA, 'utf8'))
const LETTERS = ['a', 'b', 'c', 'd']

const get = async query => {
  const response = await GET(new Request(`${BASE}?${query}`))
  let body = {}
  try { body = await response.json() } catch { body = {} }
  return { status: response.status, body }
}

const answer = async payload => {
  const response = await POST(new Request(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }))
  let body = {}
  try { body = await response.json() } catch { body = {} }
  return { status: response.status, body }
}

test('every question has four options, a valid key and an explanation', () => {
  assert.equal(stored.length, 138)
  assert.equal(new Set(stored.map(item => item.id)).size, 138)
  for (const item of stored) {
    assert.equal(item.subject, SUBJECT)
    assert.match(item.source, /^FMGE /, `${item.id} must keep its session`)
    assert.ok(item.question.length > 20, `${item.id} has no real question`)
    assert.deepEqual(item.options.map(option => option.id), LETTERS)
    assert.ok(item.options.every(option => option.text.length > 0))
    assert.ok(LETTERS.includes(item.correct), `${item.id} has an invalid key`)
    assert.equal(item.answer_text, item.options.find(option => option.id === item.correct).text)
    assert.ok(item.explanation.length > 20, `${item.id} has no explanation`)
  }
})

test('the catalog offers the bank beside the existing three', async () => {
  const { status, body } = await get('type=catalog')
  assert.equal(status, 200)
  assert.equal(body.questionBanks.length, 4)
  const bank = body.questionBanks.find(item => item.subject === SUBJECT)
  assert.deepEqual(bank, { subject: SUBJECT, questions: 138 })
})

test('a practice set is drawn without shipping the answer key', async () => {
  const { status, body } = await get(`type=questions&subject=${encodeURIComponent(SUBJECT)}`)
  assert.equal(status, 200)
  assert.equal(body.totalQuestions, 138)
  assert.equal(body.questions.length, 20)
  for (const item of body.questions) {
    assert.equal(item.options.length, 4)
    for (const hidden of ['correct', 'explanation', 'answer_text']) {
      assert.equal(hidden in item, false, `${hidden} must not reach the browser`)
    }
  }
})

test('answering is graded against the stored key', async () => {
  const item = stored[0]
  const right = await answer({ subject: SUBJECT, question_id: item.id, selected_option_id: item.correct })
  assert.equal(right.status, 200)
  assert.equal(right.body.is_correct, true)
  assert.equal(right.body.correct_option_id, item.correct)
  assert.equal(right.body.explanation, item.explanation)

  const other = item.options.find(option => option.id !== item.correct).id
  const wrong = await answer({ subject: SUBJECT, question_id: item.id, selected_option_id: other })
  assert.equal(wrong.status, 200)
  assert.equal(wrong.body.is_correct, false)
  assert.equal(wrong.body.correct_option_id, item.correct)
})

test('a question or bank that does not exist is refused', async () => {
  assert.equal((await answer({ subject: SUBJECT, question_id: 'microbiology-pyq-999', selected_option_id: 'a' })).status, 404)
  assert.equal((await answer({ subject: SUBJECT, question_id: stored[0].id, selected_option_id: 'z' })).status, 400)
  assert.equal((await get('type=questions&subject=No%20Such%20Bank')).status, 400)
})
