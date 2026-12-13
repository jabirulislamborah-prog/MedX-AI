// The FMGE PYQ banks join the three subject banks: same shape, same endpoints,
// key graded server-side and never shipped with a practice set.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

process.env.CURATED_TEXT_LIBRARY_REVIEWED = 'true'

const ROUTE = path.join(process.cwd(), 'app/api/curated-text/route.js')
const DATA_DIR = path.join(process.cwd(), 'lib/data/extracted/qbank')
const { GET, POST } = await import(pathToFileURL(ROUTE).href)
const BASE = 'http://localhost/api/curated-text'
const LETTERS = ['a', 'b', 'c', 'd']

const BANKS = [
  { subject: 'ENT PYQ', file: 'ent-pyq.json', slug: 'ent-pyq' },
  { subject: 'Microbiology PYQ', file: 'microbiology-pyq.json', slug: 'microbiology-pyq' },
  { subject: 'Pathology PYQ', file: 'pathology-pyq.json', slug: 'pathology-pyq' },
]
const stored = new Map()
for (const bank of BANKS) {
  stored.set(bank.subject, JSON.parse(await readFile(path.join(DATA_DIR, bank.file), 'utf8')))
}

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

test('every PYQ question has four options, a valid key and an explanation', () => {
  for (const { subject, slug } of BANKS) {
    const questions = stored.get(subject)
    assert.ok(questions.length > 0, `${subject} is empty`)
    assert.equal(new Set(questions.map(item => item.id)).size, questions.length, `${subject}: duplicate ids`)
    for (const item of questions) {
      assert.equal(item.subject, subject)
      assert.ok(item.id.startsWith(`${slug}-`), `${item.id} does not belong to ${subject}`)
      assert.match(item.source, /^FMGE /, `${item.id} must keep its session`)
      assert.ok(item.question.length > 20, `${item.id} has no real question`)
      assert.deepEqual(item.options.map(option => option.id), LETTERS, `${item.id}: option ids`)
      assert.ok(item.options.every(option => option.text.length > 0), `${item.id}: empty option`)
      assert.ok(LETTERS.includes(item.correct), `${item.id} has an invalid key`)
      assert.equal(item.answer_text, item.options.find(option => option.id === item.correct).text)
      assert.ok(item.explanation.length > 20, `${item.id} has no explanation`)
    }
  }
})

test('the catalog offers every FMGE PYQ bank beside the subject banks', async () => {
  const { status, body } = await get('type=catalog')
  assert.equal(status, 200)
  // Six earlier banks plus the thirteen notes-derived PYQ banks, which have
  // their own catalog test.
  assert.equal(body.questionBanks.length, 19)
  for (const { subject } of BANKS) {
    const listed = body.questionBanks.find(item => item.subject === subject)
    assert.deepEqual(listed, { subject, questions: stored.get(subject).length })
  }
})

test('a practice set is drawn without shipping the answer key', async () => {
  for (const { subject } of BANKS) {
    const { status, body } = await get(`type=questions&subject=${encodeURIComponent(subject)}`)
    assert.equal(status, 200)
    assert.equal(body.totalQuestions, stored.get(subject).length)
    assert.equal(body.questions.length, 20)
    for (const item of body.questions) {
      assert.equal(item.options.length, 4)
      for (const hidden of ['correct', 'explanation', 'answer_text']) {
        assert.equal(hidden in item, false, `${subject}: ${hidden} must not reach the browser`)
      }
    }
  }
})

test('answering is graded against the stored key', async () => {
  for (const { subject } of BANKS) {
    const item = stored.get(subject)[0]
    const right = await answer({ subject, question_id: item.id, selected_option_id: item.correct })
    assert.equal(right.status, 200)
    assert.equal(right.body.is_correct, true)
    assert.equal(right.body.correct_option_id, item.correct)
    assert.equal(right.body.explanation, item.explanation)

    const other = item.options.find(option => option.id !== item.correct).id
    const wrong = await answer({ subject, question_id: item.id, selected_option_id: other })
    assert.equal(wrong.status, 200)
    assert.equal(wrong.body.is_correct, false)
    assert.equal(wrong.body.correct_option_id, item.correct)
  }
})

test('a question or bank that does not exist is refused', async () => {
  for (const { subject } of BANKS) {
    const item = stored.get(subject)[0]
    assert.equal((await answer({ subject, question_id: 'no-such-question', selected_option_id: 'a' })).status, 404)
    assert.equal((await answer({ subject, question_id: item.id, selected_option_id: 'z' })).status, 400)
  }
  assert.equal((await get('type=questions&subject=No%20Such%20Bank')).status, 400)
})
