// The unpublished path: with the publication switch off, nothing opens and
// every refusal names that reason. The route reads the switch at import time,
// so this file imports its own evaluated copy of the real module.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

process.env.CURATED_TEXT_LIBRARY_REVIEWED = 'false'

const ROUTE = path.join(process.cwd(), 'app/api/curated-text/route.js')
const { GET } = await import(`${pathToFileURL(ROUTE).href}?state=unpublished`)
const BASE = 'http://localhost/api/curated-text'

const get = async query => {
  const response = await GET(new Request(`${BASE}?${query}`))
  let body = {}
  try { body = await response.json() } catch { body = {} }
  return { status: response.status, body }
}

const notesUrl = subject => `type=notes&subject=${encodeURIComponent(subject)}&page=1`
const PUBLICATION_REASON = /not published/

test('the catalog reports published=false while the switch is off', async () => {
  const { status, body } = await get('type=catalog')
  assert.equal(status, 200)
  assert.equal(body.published, false)
  assert.equal(body.notes.length, 38)
})

test('notes refuse while unpublished, naming the reason and no page text', async () => {
  for (const subject of ['Anatomy (Full Notes)', 'Ophthalmology (Full Notes)']) {
    const { status, body } = await get(notesUrl(subject))
    assert.equal(status, 403, `${subject} must refuse while unpublished`)
    assert.match(body.error, PUBLICATION_REASON, `${subject} must name why it refuses`)
    assert.equal(body.text, undefined, `${subject} must carry no page text`)
  }
})

test('question banks refuse while unpublished', async () => {
  const { status, body } = await get('type=questions&subject=Pharmacology')
  assert.equal(status, 403)
  assert.match(body.error, PUBLICATION_REASON)
  assert.equal(body.questions, undefined)
})

test('contents refuse while unpublished', async () => {
  const { status, body } = await get('type=contents&subject=Medicine%20(Full%20Notes)')
  assert.equal(status, 403)
  assert.match(body.error, PUBLICATION_REASON)
  assert.equal(body.entries, undefined)
})

test('search refuses while unpublished and returns no page list', async () => {
  const { status, body } = await get('type=search&q=hypertrophic')
  assert.equal(status, 403)
  assert.match(body.error, PUBLICATION_REASON)
  assert.equal(body.results, undefined)
  assert.equal(body.matched, undefined)
})
