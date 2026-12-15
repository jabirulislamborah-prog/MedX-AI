import test from 'node:test'
import assert from 'node:assert/strict'
import { shouldAskForResult, parseOutcome, planRetakeRescue, LAST_FMGE } from '../lib/fmge/outcome.js'

test('asks once the result is out, stops after reporting or 120 days', () => {
  assert.equal(shouldAskForResult(null, new Date('2026-11-29T12:00:00Z')), false)
  assert.equal(shouldAskForResult(null, new Date('2026-12-16T12:00:00Z')), true)
  assert.equal(shouldAskForResult({ outcome: 'passed' }, new Date('2026-12-16T12:00:00Z')), false)
  assert.equal(shouldAskForResult(null, new Date('2027-04-15T12:00:00Z')), false)
  assert.equal(LAST_FMGE.session, '2026-10')
})

test('parses outcomes and rejects impossible scores', () => {
  assert.deepEqual(parseOutcome({ outcome: 'not_passed', score: 132 }), { outcome: 'not_passed', score: 132 })
  assert.deepEqual(parseOutcome({ outcome: 'passed' }), { outcome: 'passed', score: null })
  assert.deepEqual(parseOutcome({ outcome: 'did_not_sit', score: 90 }), { outcome: 'did_not_sit', score: null })
  assert.equal(parseOutcome({ outcome: 'passed', score: 120 }), null)
  assert.equal(parseOutcome({ outcome: 'not_passed', score: 170 }), null)
  assert.equal(parseOutcome({ outcome: 'not_passed', score: 301 }), null)
  assert.equal(parseOutcome({ outcome: 'not_passed', score: 1.5 }), null)
  assert.equal(parseOutcome({ outcome: 'maybe' }), null)
})

const plan = {
  hasData: true,
  expectedScore: 128,
  subjects: [
    { subject: 'OBG', gainable: 9.6 },
    { subject: 'Community Medicine', gainable: 7.2 },
    { subject: 'Medicine', gainable: 12.1 },
    { subject: 'ENT', gainable: 0.2 },
  ],
}

test('real score replaces the estimate and the gap is split by gainable marks', () => {
  const r = planRetakeRescue({ score: 140, passPlan: plan, weeksLeft: 6 })
  assert.equal(r.start, 140)
  assert.equal(r.gap, 20)
  assert.deepEqual(r.targets, [{ subject: 'Medicine', marks: 12 }, { subject: 'OBG', marks: 8 }])
  assert.equal(r.weeks, 6)
})

test('falls back to the estimate, then to a generic plan', () => {
  assert.equal(planRetakeRescue({ passPlan: plan }).gap, 32)
  const none = planRetakeRescue({})
  assert.equal(none.gap, null)
  assert.equal(none.questionsPerDay, 60)
  assert.equal(none.weeks, 8)
})

test('pace stays in a sane range', () => {
  const big = planRetakeRescue({ score: 60, passPlan: plan, weeksLeft: 3 })
  assert.equal(big.questionsPerDay, 150)
  assert.equal(big.mocksPerWeek, 3)
  const small = planRetakeRescue({ score: 148, passPlan: plan, weeksLeft: 10 })
  assert.equal(small.questionsPerDay, 40)
})
