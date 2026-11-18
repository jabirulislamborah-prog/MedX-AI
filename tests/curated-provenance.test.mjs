// Per-page provenance is measured data: one flag per page, consistent with the
// catalog's unreadable count, and served by the reader with the page itself.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

process.env.CURATED_TEXT_LIBRARY_REVIEWED = 'true'

const ROUTE = path.join(process.cwd(), 'app/api/curated-text/route.js')
const FLAGS = path.join(process.cwd(), 'lib/data/extracted/notes/provenance.json')
const { GET } = await import(pathToFileURL(ROUTE).href)
const BASE = 'http://localhost/api/curated-text'

const get = async query => {
  const response = await GET(new Request(`${BASE}?${query}`))
  let body = {}
  try { body = await response.json() } catch { body = {} }
  return { status: response.status, body }
}

const pageUrl = (subject, page) =>
  `type=notes&subject=${encodeURIComponent(subject)}&page=${page}`

const catalog = await get('type=catalog')
const flags = JSON.parse(await readFile(FLAGS, 'utf8'))
const bySubject = new Map(catalog.body.notes.map(note => [note.subject, note]))

test('provenance covers every page of every source, and agrees with the catalog', () => {
  assert.equal(Object.keys(flags).length, 38)
  assert.deepEqual(Object.keys(flags).sort(), catalog.body.notes.map(note => note.subject).sort())
  let pages = 0
  for (const note of catalog.body.notes) {
    const source = flags[note.subject]
    assert.equal(typeof source, 'string', `${note.subject} needs a flag string`)
    assert.equal(source.length, note.pages, `${note.subject} needs one flag per page`)
    assert.match(source, /^[nox]+$/, `${note.subject} may only contain n, o, x`)
    assert.equal(
      (source.match(/x/g) || []).length,
      note.unresolved,
      `${note.subject}: provenance and catalog must agree on unreadable pages`,
    )
    pages += source.length
  }
  assert.equal(pages, 31857)
})

test('the reader labels a page by where its words came from', async () => {
  const subject = 'Medicine (Full Notes)'
  const source = flags[subject]
  const nativePage = source.indexOf('n') + 1
  const ocrPage = source.indexOf('o') + 1
  assert.ok(nativePage > 0 && ocrPage > 0, 'Medicine must contain both kinds of page')

  const native = await get(pageUrl(subject, nativePage))
  assert.equal(native.status, 200)
  assert.equal(native.body.provenance, 'native')

  const ocr = await get(pageUrl(subject, ocrPage))
  assert.equal(ocr.status, 200)
  assert.equal(ocr.body.provenance, 'ocr')

  const markedPage = source.indexOf('x') + 1
  assert.ok(markedPage > 0, 'Medicine must contain a marked page')
  const marked = await get(pageUrl(subject, markedPage))
  assert.equal(marked.status, 200)
  assert.equal(marked.body.provenance, 'unreadable')
  assert.match(marked.body.text, /^\[No readable text detected/)
})

test('a source lists the pages that have no readable text, in order', async () => {
  for (const subject of ['Orthopaedics (Full Notes)', 'Dermatology (Full Notes)']) {
    const note = bySubject.get(subject)
    const { status, body } = await get(pageUrl(subject, 1))
    assert.equal(status, 200)
    assert.equal(body.unreadablePages.length, note.unresolved, `${subject} marked count`)
    assert.ok(body.unreadablePages.every(page => page >= 1 && page <= note.pages))
    const sorted = [...body.unreadablePages].sort((a, b) => a - b)
    assert.deepEqual(body.unreadablePages, sorted)
    // Every listed page really is a marked page, not a guess from metadata.
    const sample = body.unreadablePages.slice(0, 3)
    for (const page of sample) {
      const opened = await get(pageUrl(subject, page))
      assert.equal(opened.body.provenance, 'unreadable', `${subject} page ${page}`)
      assert.match(opened.body.text, /^\[No readable text detected/)
    }
  }
})

test('a source with no unreadable pages reports an empty list', async () => {
  const subject = 'Physiology Rapid Revision'
  const note = bySubject.get(subject)
  assert.equal(note.unresolved, 0)
  const { body } = await get(pageUrl(subject, 1))
  assert.deepEqual(body.unreadablePages, [])
  const expected = { n: 'native', o: 'ocr' }[flags[subject][0]]
  assert.equal(body.provenance, expected, 'page 1 is labelled from its own flag')
})

test('held sources still refuse, and say why, before any provenance is served', async () => {
  const held = catalog.body.notes.filter(note => note.held && !note.releasedReason)
  assert.equal(held.length, 6)
  for (const note of held) {
    const { status, body } = await get(pageUrl(note.subject, 1))
    assert.equal(status, 403)
    assert.match(body.error, /2% review threshold/)
    assert.equal(body.provenance, undefined)
    assert.equal(body.unreadablePages, undefined)
  }
})
