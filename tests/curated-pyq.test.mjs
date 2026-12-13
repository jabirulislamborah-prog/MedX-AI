// PYQ Phase 1 holds the agreed bar: literal keys only, native pages only,
// every block either emitted or excluded with a reason, and the two counts
// reconciled per bank.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

process.env.CURATED_TEXT_LIBRARY_REVIEWED = 'true'

const ROUTE = path.join(process.cwd(), 'app/api/curated-text/route.js')
const { GET } = await import(pathToFileURL(ROUTE).href)
const BASE = 'http://localhost/api/curated-text'
const DATA = path.join(process.cwd(), 'lib/data/extracted/qbank')

const HELD = [
  'Anaesthesia (Full Notes)',
  'Forensic Medicine (Full Notes)',
  'Gynaecology & Obstetrics (Full Notes)',
  'Microbiology (Full Notes)',
  'Ophthalmology (Full Notes)',
  'Pathology (Full Notes)',
]
const REASONS = new Set([
  'no answer key in the source',
  'answer key does not match its option',
  'option boundaries ambiguous',
  'options are placeholders',
  'fewer than four options',
  'stem too short',
  'stem truncated across a page break',
  'question depends on an omitted figure',
  'text came from OCR',
  'duplicate of question',
])
const NEEDS_IMAGE = /(in the (?:given|above|following) (?:diagram|figure|image|picture)|(?:diagram|figure|image|picture|photograph) (?:shown|given) (?:below|above)|(?:diagram|figure|image|picture|photograph) (?:below|above)|(?:wrongly|correctly) labell?ed|identify the (?:marked )?structure|marked [A-D] (?:in|on) the|shown in the (?:image|figure|picture)|in the (?:image|picture)|given (?:image|figure|diagram))/i

const manifest = JSON.parse(await readFile(path.join(DATA, 'pyq-notes-manifest.json'), 'utf8'))
const provenance = JSON.parse(await readFile(path.join(process.cwd(), 'lib/data/extracted/notes/provenance.json'), 'utf8'))

const slugOf = subject => subject.replace(' PYQ (Notes)', '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
const bankOf = async row => JSON.parse(await readFile(path.join(DATA, `${slugOf(row.subject)}-pyq-notes.json`), 'utf8'))
const excludedOf = async row => JSON.parse(await readFile(path.join(DATA, `${slugOf(row.subject)}-pyq-notes-excluded.json`), 'utf8'))

const catalog = await (async () => {
  const response = await GET(new Request(`${BASE}?type=catalog`))
  return (await response.json()).questionBanks
})()

test('thirteen serving sources have banks; the six held sources have none', () => {
  assert.equal(manifest.length, 13)
  const sources = manifest.map(row => row.source_subject)
  for (const held of HELD) assert.equal(sources.includes(held), false, `${held} must be absent`)
  assert.equal(manifest.reduce((sum, row) => sum + row.emitted, 0), 1752)
  assert.equal(manifest.reduce((sum, row) => sum + row.excluded, 0), 463)
})

test('every block is either emitted or excluded, and the two reconcile', async () => {
  for (const row of manifest) {
    const questions = await bankOf(row)
    const excluded = await excludedOf(row)
    assert.equal(questions.length, row.emitted, `${row.subject}: data does not match manifest`)
    assert.equal(excluded.length, row.excluded, `${row.subject}: exclusions do not match manifest`)
    assert.equal(row.blocks_found, row.emitted + row.excluded, `${row.subject}: found != emitted + excluded`)
    assert.ok(row.emitted + row.excluded > 0)
  }
})

test('every exclusion names its question, its page and a known reason', async () => {
  for (const row of manifest) {
    for (const item of await excludedOf(row)) {
      assert.equal(Number.isInteger(item.question_number), true, `${row.subject}: question_number`)
      assert.equal(Number.isInteger(item.source_page), true, `${row.subject}: source_page`)
      assert.ok(item.source_page >= 1 && item.source_page <= row.pages, `${row.subject}: page out of range`)
      assert.ok(REASONS.has(item.reason), `${row.subject}: unknown reason ${item.reason}`)
    }
  }
})

test('emitted questions keep the answer that is written in the source', async () => {
  const ids = new Set()
  for (const row of manifest) {
    for (const item of await bankOf(row)) {
      const label = `${row.subject} ${item.id}`
      assert.equal(ids.has(item.id), false, `${label}: duplicate id`)
      ids.add(item.id)
      assert.equal(item.subject, row.subject)
      assert.equal(item.exam, null)
      assert.ok(item.question.length >= 40, `${label}: stem shorter than the bar`)
      assert.equal(NEEDS_IMAGE.test(item.question), false, `${label}: image-dependent stem escaped the gate`)

      assert.equal(item.options.length, 4, `${label}: options`)
      assert.deepEqual(item.options.map(option => option.id), ['a', 'b', 'c', 'd'])
      assert.ok(item.options.every(option => option.text.trim().length > 0), `${label}: empty option`)
      assert.ok(['a', 'b', 'c', 'd'].includes(item.correct), `${label}: key`)
      assert.equal(
        item.answer_text,
        item.options.find(option => option.id === item.correct).text,
        `${label}: answer_text must be the key's option`,
      )
      assert.ok(item.explanation === null || item.explanation.length > 20, `${label}: explanation`)

      assert.ok(Array.isArray(item.source_pages) && item.source_pages.length > 0, `${label}: source pages`)
      assert.ok(item.source_pages.includes(item.source_page), `${label}: first page missing`)
      for (const page of item.source_pages) {
        assert.ok(page >= 1 && page <= row.pages, `${label}: page outside the source`)
        assert.equal(provenance[row.source_subject][page - 1], 'n', `${label}: page ${page} is not native`)
      }
    }
  }
})

test('the catalog lists each bank with the count the data holds', async () => {
  assert.equal(catalog.length, 19, 'six earlier banks plus thirteen PYQ banks')
  for (const row of manifest) {
    const listed = catalog.find(bank => bank.subject === row.subject)
    assert.ok(listed, `${row.subject} missing from the catalog`)
    assert.equal(listed.questions, row.emitted, `${row.subject}: catalog count`)
  }
})

test('a practice set from a PYQ bank never ships the key', async () => {
  const row = manifest.find(entry => entry.emitted >= 20)
  const response = await GET(new Request(`${BASE}?type=questions&subject=${encodeURIComponent(row.subject)}`))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.totalQuestions, row.emitted)
  for (const item of body.questions) {
    for (const hidden of ['correct', 'explanation', 'answer_text']) {
      assert.equal(hidden in item, false, `${hidden} must not reach the browser`)
    }
  }
})

test('the 30-per-bank audit is recorded and clean', () => {
  for (const row of manifest) {
    assert.equal(row.audit.failures.length, 0, `${row.subject}: audit failures`)
    assert.equal(row.audit.sampled, Math.min(30, row.emitted), `${row.subject}: sample size`)
  }
})
