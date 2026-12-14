import test from 'node:test'
import assert from 'node:assert/strict'
import { samplePool } from '../lib/fmge/sample.js'

const item = (id, subject, question = 'q') => ({ id, subject, question, options: [{ id: 'a', text: 'x' }] })
const pool = [...Array(6)].map((_, i) => item(`e${i}`, 'ENT')).concat([...Array(6)].map((_, i) => item(`p${i}`, 'Pathology')))

test('the sample drill follows the weakest subject when the bank covers it', () => {
  const picked = samplePool(pool, 'ent')
  assert.equal(picked.length, 5)
  assert.ok(picked.every((entry) => entry.subject === 'ENT'))
})

test('an uncovered subject falls back to a mix', () => {
  assert.equal(samplePool(pool, 'Surgery').length, 5)
})
