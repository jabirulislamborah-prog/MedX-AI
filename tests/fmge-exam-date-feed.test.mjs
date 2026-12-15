import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFeed, datesInHeadline, pickExamDate } from '../lib/fmge/exam-date-feed.js'

const P = (s) => Date.parse(s)
// Real headlines from the Google News feed, September–November 2026.
const ITEMS = [
  { title: 'NBEMS FMGE October 2026: Registration begins September 11, exam on October 31 - The Indian Express', pubDate: P('Thu, 10 Sep 2026 08:00:00 GMT') },
  { title: 'FMGE 2026 to be held thrice a year; additional exam on October 31 - Careers360', pubDate: P('Sat, 29 Aug 2026 08:00:00 GMT') },
  { title: 'NBEMS to conduct third FMGE on October 31; January test postponed - The Times of India', pubDate: P('Sat, 29 Aug 2026 08:00:00 GMT') },
  { title: 'FMGE Result october 2026 date and time out, result on November 30 at natboard.edu.in - India Today', pubDate: P('Tue, 10 Nov 2026 08:00:00 GMT') },
  { title: 'FMGE October 2026 registration begins; apply by September 25 - Careers360', pubDate: P('Fri, 11 Sep 2026 08:00:00 GMT') },
]

test('reads exam dates, not result or registration dates', () => {
  assert.deepEqual(datesInHeadline(ITEMS[0].title, ITEMS[0].pubDate), ['2026-10-31'])
  assert.deepEqual(datesInHeadline(ITEMS[3].title, ITEMS[3].pubDate), [])
  assert.deepEqual(datesInHeadline(ITEMS[4].title, ITEMS[4].pubDate), [])
})

test('handles day-first dates and explicit years', () => {
  const pub = P('2026-12-20T00:00:00Z')
  assert.deepEqual(datesInHeadline('FMGE January 2027 exam on 24 January 2027 - X', pub), ['2027-01-24'])
  assert.deepEqual(datesInHeadline('FMGE exam date: Feb 7 - X', pub), ['2027-02-07'])
  assert.deepEqual(datesInHeadline('NEET PG exam on March 3 - X', pub), [])
})

test('picks the date at least two outlets agree on', () => {
  const r = pickExamDate(ITEMS, new Date('2026-09-15T00:00:00Z'))
  assert.equal(r.date, '2026-10-31')
  assert.equal(r.outlets, 3)
})

test('a single outlet is not enough', () => {
  assert.equal(pickExamDate([ITEMS[0]], new Date('2026-09-15T00:00:00Z')), null)
})

test('a past exam date is ignored', () => {
  assert.equal(pickExamDate(ITEMS, new Date('2026-11-05T00:00:00Z')), null)
})

test('stale articles are ignored', () => {
  assert.equal(pickExamDate(ITEMS, new Date('2026-10-30T00:00:00Z')), null)
})

test('parses RSS items', () => {
  const xml = '<rss><channel><item><title><![CDATA[FMGE exam on Jan 24 &amp; more - A]]></title><pubDate>Sun, 20 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>'
  assert.deepEqual(parseFeed(xml), [{ title: 'FMGE exam on Jan 24 & more - A', pubDate: P('Sun, 20 Dec 2026 10:00:00 GMT') }])
})
