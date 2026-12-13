// Sprint Mode must answer one question: with N minutes left, what single thing
// buys the most marks? These tests pin the budget arithmetic, the one-focus
// rule and the ordering between weak topics, due cards and a cold start.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const MODULE = path.join(process.cwd(), 'lib/coach/sprint.js')
const { buildSprintPlan, pickStarterTopic, topicHref, validateSprintMinutes } = await import(pathToFileURL(MODULE).href)

const QUESTIONS = [
  { id: 1, subject: 'Anatomy', topic: 'Upper Limb', exam: 'NEET' },
  { id: 2, subject: 'Anatomy', topic: 'Upper Limb', exam: 'NEET' },
  { id: 3, subject: 'Pathology', topic: 'Neoplasia', exam: 'usMLE' },
]

const weakSnapshot = {
  weak: [{
    subject: 'Pathology',
    topic: 'Neoplasia',
    exam: 'usmle',
    mastery: 32,
    accuracy: 30,
    attempts: 8,
    priority: 0.62,
    highYield: true,
    source: 'general',
    documentId: null,
  }],
  dueCards: 2,
  recentMisses: [],
  examTarget: 'USMLE Step 1',
  coldStart: false,
}

const sumMinutes = (plan) => plan.steps.reduce((sum, step) => sum + step.minutes, 0)

test('minutes are validated as whole numbers inside the allowed window', () => {
  for (const good of [1, 5, 45, 120, '10']) {
    assert.equal(validateSprintMinutes(good).valid, true, `${good} should be accepted`)
  }
  for (const bad of [0, -5, 121, 2.5, 'abc', '', null, undefined, '5.5']) {
    assert.equal(validateSprintMinutes(bad).valid, false, `${String(bad)} should be refused`)
  }
  assert.equal(buildSprintPlan({ snapshot: weakSnapshot, minutes: 0 }), null)
})

test('five minutes is exactly one thing: a micro-read plus questions on one topic', () => {
  const plan = buildSprintPlan({ snapshot: weakSnapshot, minutes: 5, qbankQuestions: QUESTIONS })
  assert.equal(plan.mode, 'weak')
  assert.equal(plan.oneThing, true)
  assert.equal(plan.focus.topic, 'Neoplasia')
  assert.equal(sumMinutes(plan), 5)

  const reads = plan.steps.filter((step) => step.action === 'Micro-read')
  const drills = plan.steps.filter((step) => step.action === 'Drill')
  assert.equal(reads.length, 1, 'a short sprint still opens with a 2-minute read')
  assert.equal(reads[0].minutes, 2)
  assert.equal(drills.length, 1)
  assert.equal(drills[0].questions, 3)
})

test('one minute is a single question, with no reading block', () => {
  const plan = buildSprintPlan({ snapshot: weakSnapshot, minutes: 1 })
  assert.equal(sumMinutes(plan), 1)
  assert.equal(plan.steps.length, 1)
  assert.equal(plan.steps[0].action, 'Drill')
})

test('a long sprint still keeps one focus and spends the whole budget', () => {
  for (const minutes of [10, 15, 25, 45, 120]) {
    const plan = buildSprintPlan({ snapshot: weakSnapshot, minutes })
    assert.equal(sumMinutes(plan), minutes, `${minutes} minutes must be fully allocated`)
    assert.equal(plan.focus.topic, 'Neoplasia')
    assert.equal(plan.steps.filter((step) => step.action === 'Drill').length, 1)
  }
})

test('due cards win when there are no scored weak spots', () => {
  const plan = buildSprintPlan({
    snapshot: { weak: [], dueCards: 12, recentMisses: [], coldStart: true, examTarget: null },
    minutes: 5,
    qbankQuestions: QUESTIONS,
  })
  assert.equal(plan.mode, 'flashcards')
  assert.equal(sumMinutes(plan), 5)
  assert.ok(plan.steps[0].cards >= 3)
  assert.equal(plan.href, '/flashcards?source=materials')
})

test('a cold start opens the highest-yield topic for the exam target', () => {
  const plan = buildSprintPlan({
    snapshot: { weak: [], dueCards: 0, recentMisses: [], coldStart: true, examTarget: 'NEET PG' },
    minutes: 10,
    qbankQuestions: QUESTIONS,
  })
  assert.equal(plan.mode, 'starter')
  assert.equal(plan.focus.topic, 'Upper Limb')
  assert.match(plan.href, /source=general/)
  assert.match(plan.href, /topic=Upper\+Limb/)
  assert.equal(sumMinutes(plan), 10)
})

test('a recent miss is used when nothing else is scored', () => {
  const plan = buildSprintPlan({
    snapshot: {
      weak: [],
      dueCards: 0,
      recentMisses: [{ subject: 'Surgery', topic: 'Trauma', exam: 'plab', source: 'curated', missCount: 3 }],
      coldStart: true,
    },
    minutes: 5,
    qbankQuestions: QUESTIONS,
  })
  assert.equal(plan.mode, 'recent-miss')
  assert.equal(plan.focus.topic, 'Trauma')
  assert.match(plan.href, /source=curated/)
  assert.equal(sumMinutes(plan), 5)
})

test('with nothing at all the plan still fits the budget and is honest', () => {
  const plan = buildSprintPlan({ snapshot: { weak: [], dueCards: 0, recentMisses: [], coldStart: true }, minutes: 5 })
  assert.equal(plan.mode, 'empty')
  assert.equal(sumMinutes(plan), 5)
  assert.equal(plan.href, '/qbank')
})

test('deep links point at the right drill for the source', () => {
  // The exam is deliberately not part of the link: a topic's questions can be
  // labelled with another exam, which would empty the filtered session.
  assert.equal(topicHref({ source: 'general', topic: 'Neoplasia', exam: 'usMLE' }), '/qbank?source=general&topic=Neoplasia')
  assert.equal(topicHref({ source: 'materials', documentId: 'doc-1' }), '/qbank?source=materials&doc=doc-1')
  assert.equal(topicHref({ source: 'curated', subject: 'ENT PYQ' }), '/qbank?source=curated&subject=ENT%20PYQ')
  assert.equal(topicHref({ source: 'simulate' }), '/simulate')
  assert.equal(topicHref({ source: 'lesson' }), '/learn')
})

test('the starter topic is the most-represented topic in the exam bank', () => {
  const starter = pickStarterTopic(QUESTIONS, 'NEET PG')
  assert.equal(starter.subject, 'Anatomy')
  assert.equal(starter.topic, 'Upper Limb')
  assert.equal(starter.count, 2)

  assert.equal(pickStarterTopic([], 'NEET PG'), null)
})
