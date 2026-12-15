import test from 'node:test'
import assert from 'node:assert/strict'
import { FMGE_BLUEPRINT, TOTAL_MARKS, blueprintSubject, planPassLine } from '../lib/fmge/pass-planner.js'

const answers = (subject, correct, wrong) => [
  ...Array(correct).fill({ subject, is_correct: true }),
  ...Array(wrong).fill({ subject, is_correct: false }),
]

test('the blueprint adds up to the 300-mark paper', () => {
  assert.equal(Object.values(FMGE_BLUEPRINT).reduce((a, b) => a + b, 0), TOTAL_MARKS)
})

test('maps the subject names the banks use', () => {
  assert.equal(blueprintSubject('ENT PYQ'), 'ENT')
  assert.equal(blueprintSubject('Micro'), 'Microbiology')
  assert.equal(blueprintSubject('PSM'), 'Community Medicine')
  assert.equal(blueprintSubject('OBG'), 'Obstetrics & Gynaecology')
  assert.equal(blueprintSubject('General Surgery'), 'Surgery')
  assert.equal(blueprintSubject('Radiotherapy'), 'Radiotherapy')
  assert.equal(blueprintSubject('Cooking'), null)
})

test('with no answers the estimate sits below the pass line and says so', () => {
  const plan = planPassLine([])
  assert.equal(plan.hasData, false)
  assert.equal(plan.expectedScore, 135)
  assert.ok(plan.passChance < 50)
  assert.equal(plan.coverage, 0)
})

test('strong answers across every subject push the pass chance high', () => {
  const all = Object.keys(FMGE_BLUEPRINT).flatMap((s) => answers(s, 16, 4))
  const plan = planPassLine(all)
  assert.ok(plan.expectedScore > 190, String(plan.expectedScore))
  assert.ok(plan.passChance >= 95)
  assert.equal(plan.coverage, 100)
})

test('focus favours big weak subjects over small ones', () => {
  const plan = planPassLine([...answers('Community Medicine', 3, 17), ...answers('Psychiatry', 1, 19)])
  assert.equal(plan.focus[0].subject, 'Community Medicine')
  assert.ok(plan.focus.every((s) => s.gainable > 0))
})

test('a few lucky answers do not swing the estimate much', () => {
  const plan = planPassLine(answers('ENT', 3, 0))
  const ent = plan.subjects.find((s) => s.subject === 'ENT')
  assert.ok(ent.accuracy < 65, String(ent.accuracy))
  assert.equal(ent.practised, false)
})
