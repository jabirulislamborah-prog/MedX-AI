// Contents are derived from the text, so they are checked against the text: a
// listed page really starts with its heading, and a held source has none.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

process.env.CURATED_TEXT_LIBRARY_REVIEWED = 'true'

const ROUTE = path.join(process.cwd(), 'app/api/curated-text/route.js')
const { GET } = await import(pathToFileURL(ROUTE).href)
const BASE = 'http://localhost/api/curated-text'

const get = async query => {
  const response = await GET(new Request(`${BASE}?${query}`))
  let body = {}
  try { body = await response.json() } catch { body = {} }
  return { status: response.status, body }
}

const contentsUrl = subject => `type=contents&subject=${encodeURIComponent(subject)}`
const pageUrl = (subject, page) => `type=notes&subject=${encodeURIComponent(subject)}&page=${page}`

const catalog = await get('type=catalog')
const bySubject = new Map(catalog.body.notes.map(note => [note.subject, note]))
const medicine = await get(contentsUrl('Medicine (Full Notes)'))

test('a contents list is marked as derived and stays inside the source', () => {
  assert.equal(medicine.status, 200)
  assert.equal(medicine.body.derived, true)
  assert.match(medicine.body.basis, /heading/i)
  assert.ok(medicine.body.entries.length > 40, `only ${medicine.body.entries.length} entries for 2,800 pages`)
  const pages = bySubject.get('Medicine (Full Notes)').pages
  for (const entry of medicine.body.entries) {
    assert.ok(entry.page >= 1 && entry.page <= pages, `${entry.title} points outside the source`)
    assert.ok(entry.title.length > 2 && entry.title.length <= 90, `unexpected title length: ${entry.title}`)
  }
})

test('entries are ordered by page and never repeat back to back', () => {
  const seen = medicine.body.entries.map(entry => entry.page)
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b))
  const titles = medicine.body.entries.map(entry => entry.title.toLowerCase())
  for (let i = 1; i < titles.length; i += 1) assert.notEqual(titles[i], titles[i - 1])
})

test('a listed page really starts with the heading it is filed under', async () => {
  for (const entry of medicine.body.entries.slice(0, 4)) {
    const { status, body } = await get(pageUrl('Medicine (Full Notes)', entry.page))
    assert.equal(status, 200)
    const firstLine = body.text.split('\n').map(line => line.trim()).find(Boolean) || ''
    const cleaned = firstLine.replace(/^[^\p{L}\p{N}]+/u, '')
    assert.equal(cleaned.toLowerCase(), entry.title.toLowerCase(), `page ${entry.page} does not start with its heading`)
  }
})

test('a rapid revision exposes its chapters', async () => {
  const { status, body } = await get(contentsUrl('Medicine Rapid Revision'))
  assert.equal(status, 200)
  assert.ok(body.entries.length >= 3, `only ${body.entries.length} entries`)
  assert.ok(body.entries.every(entry => entry.page >= 1 && entry.page <= 188))
})

test('the list looks like headings, not questions or noise', () => {
  for (const entry of medicine.body.entries) {
    assert.ok(!entry.title.includes('@'), `noise: ${entry.title}`)
    assert.ok(!/^Q\s?\d/i.test(entry.title), `question text: ${entry.title}`)
    assert.ok(!/^(correct answer|explanation)/i.test(entry.title), `answer text: ${entry.title}`)
    assert.ok(!entry.title.startsWith('[No readable'), `marker: ${entry.title}`)
  }
})

test('a held source has no contents, and says why', async () => {
  const held = catalog.body.notes.filter(note => note.held && !note.releasedReason)
  assert.equal(held.length, 5)
  for (const note of held) {
    const { status, body } = await get(contentsUrl(note.subject))
    assert.equal(status, 403, `${note.subject} must not describe its headings`)
    assert.match(body.error, /2% review threshold/)
    assert.equal(body.entries, undefined)
  }
})

test('a released source has contents even though it is still counted as held', async () => {
  const { status, body } = await get(contentsUrl('Orthopaedics (Full Notes)'))
  assert.equal(status, 200)
  assert.ok(body.entries.length > 0)
})

test('an unknown subject is refused', async () => {
  assert.equal((await get(contentsUrl('Nope (Full Notes)'))).status, 400)
})
