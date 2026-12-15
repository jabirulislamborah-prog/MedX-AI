import test from 'node:test'
import assert from 'node:assert/strict'
import { examCountdown } from '../lib/fmge/exam-date.js'

test('an unannounced date shows the window', () => {
  assert.deepEqual(examCountdown({ date: null, window: 'Jan–Feb 2027' }), { status: 'tba', window: 'Jan–Feb 2027' })
})

test('counts whole IST days to the exam', () => {
  const now = new Date('2026-12-15T20:00:00+05:30')
  const r = examCountdown({ date: '2027-01-24' }, now)
  assert.equal(r.status, 'scheduled')
  assert.equal(r.days, 40)
  assert.equal(r.weeks, 5)
})

test('late-night UTC still uses the IST calendar day', () => {
  const now = new Date('2027-01-23T19:00:00Z') // 24 Jan 00:30 IST
  assert.equal(examCountdown({ date: '2027-01-24' }, now).days, 0)
})

test('a past exam date is reported as past', () => {
  const now = new Date('2027-02-01T10:00:00+05:30')
  assert.equal(examCountdown({ date: '2027-01-24', window: 'x' }, now).status, 'past')
})
