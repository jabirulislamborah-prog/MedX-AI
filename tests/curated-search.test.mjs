// Search must reach pages the reader can open, and held sources must stay out
// of it entirely: no result, no snippet, no count. The leak assertion uses a
// word that exists only in a held file, so it cannot pass by accident.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

process.env.CURATED_TEXT_LIBRARY_REVIEWED = 'true'

const ROUTE = path.join(process.cwd(), 'app/api/curated-text/route.js')
const DATA = path.join(process.cwd(), 'lib/data/extracted/notes')
const { GET } = await import(pathToFileURL(ROUTE).href)
const BASE = 'http://localhost/api/curated-text'

// The catalog does not expose file names, so read them from the same NOTES map
// the route serves from. Behaviour is still asserted through the real route.
const routeSource = await readFile(ROUTE, 'utf8')
const NOTES = Object.fromEntries(
  [...routeSource.matchAll(/'([^']+)': \{ file: '([^']+)', pages: (\d+), kind: '(full|rapid)' \}/g)]
    .map(([, subject, file, pages]) => [subject, { file, pages: Number(pages) }]),
)

const get = async query => {
  const response = await GET(new Request(`${BASE}?${query}`))
  let body = {}
  try { body = await response.json() } catch { body = {} }
  return { status: response.status, body }
}

const search = query => get(`type=search&q=${encodeURIComponent(query)}`)
const notesUrl = (subject, page) => `type=notes&subject=${encodeURIComponent(subject)}&page=${page}`
const flat = text => text.replace(/\s+/g, ' ').toLowerCase()

const catalog = await get('type=catalog')
const held = catalog.body.notes
  .filter(note => note.held && !note.releasedReason)
  .map(note => note.subject)
const serving = catalog.body.notes.filter(note => !held.includes(note.subject))

test('a phrase returns page-level hits that the reader can open', async () => {
  const phrase = 'hypertrophic cardiomyopathy'
  const { status, body } = await search(phrase)
  assert.equal(status, 200)
  assert.ok(body.matched > 0, 'the phrase must match pages')
  assert.ok(body.results.length > 0 && body.results.length <= 40, 'results are bounded')

  const hit = body.results.find(item => item.subject === 'Medicine (Full Notes)')
  assert.ok(hit, 'the Medicine page is ranked')
  assert.ok(hit.page >= 1 && hit.page <= NOTES[hit.subject].pages, 'the hit page is inside its source')
  assert.ok(hit.snippet.length > 0, 'the hit carries a snippet')

  const opened = await get(notesUrl(hit.subject, hit.page))
  assert.equal(opened.status, 200, 'the reader opens at the hit')
  assert.ok(flat(opened.body.text).includes(phrase), 'the page contains the phrase')
  assert.ok(flat(hit.snippet).includes(phrase), 'the snippet is cut from the matched page')
})

test('a held source contributes no result, snippet or count', async () => {
  assert.equal(held.length, 5)
  const servingText = flat((await Promise.all(
    serving.map(note => readFile(path.join(DATA, NOTES[note.subject].file), 'utf8')),
  )).join('\n'))

  const heldText = await readFile(path.join(DATA, NOTES[held[held.length - 1]].file), 'utf8')
  const unique = (heldText.toLowerCase().match(/[a-z]{12,}/g) || []).find(word => !servingText.includes(word))
  assert.ok(unique, 'a word that exists only in a held source must exist for this test to mean anything')

  const { status, body } = await search(unique)
  assert.equal(status, 200)
  assert.equal(body.matched, 0, 'a held-only word must match no page at all')
  assert.deepEqual(body.results, [], 'a held-only word must return no page')
  assert.ok(body.results.every(hit => !held.includes(hit.subject)), 'no result may come from a held source')
  assert.ok(body.results.every(hit => !flat(hit.snippet).includes(unique)), 'no snippet may contain held text')
  assert.equal(body.heldExcluded.length, held.length, 'every held source is named as not searched')
  for (const subject of held) assert.ok(body.heldExcluded.includes(subject), `${subject} must be named as excluded`)
})

test('an owner-released source is searchable and not excluded', async () => {
  const releasedSubject = catalog.body.notes.find(note => note.held && note.releasedReason).subject
  const releasedText = flat(await readFile(path.join(DATA, NOTES[releasedSubject].file), 'utf8'))
  assert.ok(releasedText.includes('salter-harris'), 'the released source contains the probe phrase')

  const { status, body } = await search('salter-harris')
  assert.equal(status, 200)
  assert.ok(body.results.some(hit => hit.subject === releasedSubject), 'the released source returns a hit')
  assert.ok(!body.heldExcluded.includes(releasedSubject), 'the released source is not listed as excluded')
})

test('broad results stay inside the serving set', async () => {
  const { body } = await search('blood pressure')
  assert.ok(body.matched > 0)
  assert.ok(body.results.every(hit => !held.includes(hit.subject)), 'no held source may appear in results')
})

test('search boundaries do not leak or crash', async () => {
  const markers = await search('readable text detected')
  assert.equal(markers.body.matched, 0, 'unreadable-page markers are not searchable')

  assert.equal((await search('ab')).status, 400, 'a query under three letters is rejected')
  assert.equal((await get('type=search')).status, 400, 'a missing query is rejected')
  const punctuation = await search('(full notes)')
  assert.equal(punctuation.status, 200, 'regex characters in a query do not break the search')
  assert.equal(typeof punctuation.body.matched, 'number')
})
