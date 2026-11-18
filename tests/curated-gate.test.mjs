// The curated library's gate contract. A refactor that opens a held source,
// hides a refusal, or drops the measured numbers from the message fails here.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

// The route reads the publication switch when it is imported, so it is set
// before that import rather than inside a test.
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

const notesUrl = (subject, page = 1) =>
  `type=notes&subject=${encodeURIComponent(subject)}&page=${page}`

const catalog = await get('type=catalog')
const held = catalog.body.notes.filter(note => note.held && !note.releasedReason)
const released = catalog.body.notes.filter(note => note.held && note.releasedReason)
const serving = catalog.body.notes.filter(note => !held.includes(note))

test('the catalog lists 38 sources, 32 of which serve', () => {
  assert.equal(catalog.status, 200)
  assert.equal(catalog.body.notes.length, 38)
  assert.equal(held.length, 6, `held: ${held.map(note => note.subject).join(', ')}`)
  assert.equal(released.length, 1, `released: ${released.map(note => note.subject).join(', ')}`)
  assert.equal(serving.length, 32)
})

// The rule is the contract, not the current list: a source is held exactly
// when more than 2% of its pages carry no readable text. Data changes move the
// list; this test holds the rule steady.
test('a source is held exactly when more than 2% of its pages could not be read', () => {
  for (const note of catalog.body.notes) {
    const expected = note.unresolved / note.pages > 0.02
    assert.equal(
      note.held,
      expected,
      `${note.subject}: ${note.unresolved} of ${note.pages} pages unreadable must ${expected ? '' : 'not '}be held`,
    )
  }
})

test('every source the catalog calls serving returns its first page', async () => {
  const refusals = []
  for (const note of serving) {
    const { status, body } = await get(notesUrl(note.subject))
    if (status !== 200 || typeof body.text !== 'string' || body.totalPages !== note.pages) {
      refusals.push(`${note.subject}: ${status}`)
    }
  }
  assert.deepEqual(refusals, [], `sources that should serve did not: ${refusals.join('; ')}`)
})

test('every held source refuses with its unreadable count and the 2% threshold', async () => {
  assert.equal(held.length, 6)
  for (const note of held) {
    const { status, body } = await get(notesUrl(note.subject))
    assert.equal(status, 403, `${note.subject} must stay held`)
    assert.match(
      body.error,
      new RegExp(`${note.unresolved} of ${note.pages} pages could not be read`),
      `${note.subject} must name its unreadable count`,
    )
    assert.match(body.error, /2% review threshold/, `${note.subject} must name the threshold`)
    assert.equal(body.text, undefined, `${note.subject} must not leak page text in a refusal`)
  }
})

test('an owner-released source serves while still being counted as held', async () => {
  for (const note of released) {
    const { status, body } = await get(notesUrl(note.subject))
    assert.equal(status, 200, `${note.subject} is released and must serve`)
    assert.equal(body.totalPages, note.pages)
    assert.ok(note.unresolved > 0, `${note.subject} keeps its unreadable count`)
  }
})
