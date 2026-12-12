// FMGE mock paper: deterministic builds, server-side grading, no negative marking.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PAPER_SIZE,
  buildPaper,
  gradePaper,
  isValidSeed,
  passLineFor,
  publicPaper,
} from '../lib/fmge/paper.js'
import { buildFmgePool } from '../lib/fmge/pool.js'

function syntheticPool(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `q${String(i).padStart(4, '0')}`,
    subject: i % 2 ? 'Pathology' : 'Microbiology',
    topic: 't',
    question: `Question ${i}`,
    options: ['a', 'b', 'c', 'd'].map((id) => ({ id, text: id })),
    correct: 'a',
    explanation: 'because',
  }))
}

test('the pool keeps only FMGE, answerable, keyed, unique items', () => {
  const pool = buildFmgePool([
    { id: 1, subject: 'Pathology PYQ', exam: 'FMGE', question: 'ok', options: [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }], correct: 'B' },
    { id: 1, subject: 'Pathology PYQ', exam: 'FMGE', question: 'dup', options: [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }], correct: 'a' },
    { id: 2, subject: 'ENT PYQ', exam: 'usmLE', question: 'wrong exam', options: [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }], correct: 'a' },
    { id: 3, subject: 'ENT PYQ', exam: 'FMGE', question: 'no key', options: [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }], correct: 'z' },
    { id: 4, subject: 'ENT PYQ', exam: 'FMGE', question: '', options: [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }], correct: 'a' },
  ])
  assert.deepEqual(pool.map((q) => [q.id, q.subject, q.correct]), [['1', 'Pathology', 'b']])
})

test('seeds are validated', () => {
  assert.equal(isValidSeed('abcd1234'), true)
  assert.equal(isValidSeed('short'), false)
  assert.equal(isValidSeed('../../etc'), false)
  assert.equal(isValidSeed(undefined), false)
})

test('the same seed always rebuilds the same paper', () => {
  const pool = syntheticPool(400)
  const a = buildPaper(pool, 'seed12345').map((q) => q.id)
  const b = buildPaper([...pool].reverse(), 'seed12345').map((q) => q.id)
  assert.deepEqual(a, b)
  assert.equal(a.length, PAPER_SIZE)
  assert.notDeepEqual(a, buildPaper(pool, 'other6789').map((q) => q.id))
})

test('a paper never exceeds the pool and pass line is half, rounded up', () => {
  assert.equal(buildPaper(syntheticPool(50), 'seed12345').length, 50)
  assert.equal(passLineFor(300), 150)
  assert.equal(passLineFor(301), 151)
})

test('grading: right = +1, wrong = 0, unanswered = 0 (no negative marking)', () => {
  const pool = syntheticPool(10)
  const seed = 'seed12345'
  const paper = buildPaper(pool, seed, 10)
  const answers = {
    [paper[0].id]: 'a', // correct
    [paper[1].id]: 'b', // wrong
    // rest unanswered
  }
  const g = gradePaper(pool, seed, answers, 10)
  assert.equal(g.total, 10)
  assert.equal(g.correct, 1)
  assert.equal(g.unanswered, 8)
  assert.equal(g.passLine, 5)
  assert.equal(g.passed, false)
})

test('grading ignores answers to questions not on this paper', () => {
  const pool = syntheticPool(20)
  const g = gradePaper(pool, 'seed12345', { q9999: 'a' }, 5)
  assert.equal(g.correct, 0)
  assert.equal(g.unanswered, 5)
})

test('the public paper never exposes the key or explanations', () => {
  const pub = publicPaper(syntheticPool(5), 'seed12345', 5)
  for (const q of pub) {
    assert.equal('correct' in q, false)
    assert.equal('explanation' in q, false)
  }
})
