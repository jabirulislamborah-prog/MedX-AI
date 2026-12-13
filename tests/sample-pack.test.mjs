// The sample pack is the first-run path for new accounts and store reviewers.
// These tests pin its rights basis, its internal answer-key consistency, and
// the seed route's one-pack-per-learner behaviour.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { SAMPLE_PACK, SAMPLE_PACK_COUNTS } from '../lib/samples/lesson-pack.js'
import { __seed, __setUser, __table } from './support/stubs/app-deps.mjs'

const ROUTE = path.join(process.cwd(), 'app/api/sample-pack/route.js')
const { POST } = await import(pathToFileURL(ROUTE).href)

const seedRequest = () => new Request('http://localhost/api/sample-pack', {
  method: 'POST',
  headers: { Origin: 'http://localhost' },
})

const resetTables = () => {
  for (const table of ['documents', 'lessons', 'lesson_questions', 'flashcards', 'qbank_questions']) {
    __seed(table, [])
  }
  __setUser({ id: 'sample-test-user' })
}

test('the sample pack states a clear, original rights basis', () => {
  const rights = SAMPLE_PACK.meta.rights
  assert.equal(rights.holder, 'MedDrill')
  assert.equal(rights.license, 'CC BY 4.0')
  assert.match(rights.licenseUrl, /^https:\/\/creativecommons\.org\//)
  assert.match(rights.basis, /Original content/)
  assert.match(rights.basis, /No third-party/)
  assert.match(rights.medicalReview, /Educational use only/)
  assert.equal(SAMPLE_PACK.meta.version, '1.0.0')
})

test('every lesson question is answerable and its key agrees with its options', () => {
  const questions = SAMPLE_PACK.lesson.questions
  assert.ok(questions.length >= 6, 'a sample lesson needs enough questions to be a real session')

  for (const [index, question] of questions.entries()) {
    assert.ok(question.question?.trim(), `question ${index} has no stem`)
    assert.ok(question.explanation?.trim(), `question ${index} has no explanation`)

    if (question.type === 'mcq') {
      const ids = question.options.map((option) => option.id)
      assert.equal(new Set(ids).size, ids.length, `question ${index} has duplicate option ids`)
      const correct = question.options.filter((option) => option.is_correct === true)
      assert.equal(correct.length, 1, `question ${index} must have exactly one correct option`)
      assert.equal(correct[0].id, question.correctAnswer, `question ${index} key mismatch`)
      assert.ok(question.options.length >= 2)
    } else if (question.type === 'true_false') {
      assert.ok(['true', 'false'].includes(question.correctAnswer), `question ${index} has an invalid boolean key`)
    } else if (question.type === 'cloze') {
      assert.ok(question.correctAnswer?.trim(), `question ${index} has no cloze answer`)
    } else {
      assert.fail(`question ${index} has an unsupported type: ${question.type}`)
    }
  }
})

test('flashcards and QBank questions are complete and use valid keys', () => {
  assert.equal(SAMPLE_PACK.flashcards.length, SAMPLE_PACK_COUNTS.flashcards)
  assert.equal(SAMPLE_PACK.qbank.length, SAMPLE_PACK_COUNTS.questions)
  assert.equal(SAMPLE_PACK_COUNTS.lessons, 1)

  const fronts = new Set()
  for (const card of SAMPLE_PACK.flashcards) {
    assert.ok(card.front?.trim(), 'a flashcard has no front')
    assert.ok(card.back?.trim(), 'a flashcard has no back')
    assert.equal(fronts.has(card.front), false, `duplicate flashcard front: ${card.front}`)
    fronts.add(card.front)
  }

  for (const [index, question] of SAMPLE_PACK.qbank.entries()) {
    assert.ok(question.stem?.trim(), `QBank question ${index} has no stem`)
    assert.ok(question.explanation?.trim(), `QBank question ${index} has no explanation`)
    const ids = question.options.map((option) => option.id)
    assert.equal(new Set(ids).size, ids.length, `QBank question ${index} has duplicate option ids`)
    assert.ok(ids.includes(question.correct), `QBank question ${index} key is not an option`)
    assert.ok(question.options.length >= 2)
  }
})

test('a signed-out visitor cannot seed a pack', async () => {
  resetTables()
  __setUser(null)
  const response = await POST(seedRequest())
  assert.equal(response.status, 401)
  assert.equal(__table('documents').length, 0)
})

test('the first tap seeds one complete private pack with no AI processing', async () => {
  resetTables()
  const response = await POST(seedRequest())
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.already_exists, false)
  assert.ok(body.lesson_id)
  assert.equal(body.generated.lessons, 1)
  assert.equal(body.generated.flashcards, SAMPLE_PACK_COUNTS.flashcards)
  assert.equal(body.generated.questions, SAMPLE_PACK_COUNTS.questions)

  const documents = __table('documents')
  assert.equal(documents.length, 1)
  assert.equal(documents[0].user_id, 'sample-test-user')
  assert.equal(documents[0].source_type, 'sample')
  assert.equal(documents[0].status, 'ready')
  assert.equal(documents[0].title, SAMPLE_PACK.meta.documentTitle)

  assert.equal(__table('lessons').length, 1)
  assert.equal(__table('lesson_questions').length, SAMPLE_PACK.lesson.questions.length)
  assert.equal(__table('flashcards').length, SAMPLE_PACK.flashcards.length)
  assert.equal(__table('qbank_questions').length, SAMPLE_PACK.qbank.length)

  for (const card of __table('flashcards')) {
    assert.ok(card.next_review_at, 'sample cards must be due on the first visit')
  }
  const firstQbank = __table('qbank_questions')[0]
  assert.ok(firstQbank.options.some((option) => option.id === firstQbank.correct_option_id))
})

test('tapping again reuses the same pack instead of adding duplicate study assets', async () => {
  const firstDocument = __table('documents')[0]
  const firstLesson = __table('lessons')[0]
  const response = await POST(seedRequest())
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.equal(body.already_exists, true)
  assert.equal(body.document_id, firstDocument.id)
  assert.equal(body.lesson_id, firstLesson.id)
  assert.equal(__table('documents').length, 1)
  assert.equal(__table('lessons').length, 1)
  assert.equal(__table('lesson_questions').length, SAMPLE_PACK.lesson.questions.length)
  assert.equal(__table('flashcards').length, SAMPLE_PACK.flashcards.length)
  assert.equal(__table('qbank_questions').length, SAMPLE_PACK.qbank.length)
})
