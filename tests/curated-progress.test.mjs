// The reader's address and its resume position. The URL helpers are pure; the
// position is stored per session user through the real progress route.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

process.env.CURATED_TEXT_LIBRARY_REVIEWED = 'true'

const ROUTE = path.join(process.cwd(), 'app/api/curated-text/progress/route.js')
const { GET, POST } = await import(pathToFileURL(ROUTE).href)
const { buildReadingLocation, parseReadingLocation } = await import(
  pathToFileURL(path.join(process.cwd(), 'lib/curated/reading-location.js')).href
)

const BASE = 'http://localhost/api/curated-text/progress'

const read = async () => {
  const response = await GET(new Request(BASE))
  return { status: response.status, body: await response.json(), headers: response.headers }
}

const write = async body => {
  const response = await POST(new Request(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }))
  return { status: response.status, body: await response.json() }
}

test('a reading location survives a round trip through the URL', () => {
  const subject = 'Gynaecology & Obstetrics (Full Notes)'
  const location = buildReadingLocation(subject, 1633)
  assert.equal(location.startsWith('/curated?'), true)
  assert.deepEqual(parseReadingLocation(location.slice('/curated'.length)), { subject, page: 1633 })
})

test('a location with no readable subject or page is rejected', () => {
  assert.equal(parseReadingLocation(''), null)
  assert.equal(parseReadingLocation('?subject='), null)
  assert.equal(parseReadingLocation('?page=4'), null)
  assert.equal(parseReadingLocation('?subject=Medicine%20(Full%20Notes)&page=0'), null)
  assert.equal(parseReadingLocation('?subject=Medicine%20(Full%20Notes)&page=abc'), null)
  assert.equal(parseReadingLocation('?subject=Medicine%20(Full%20Notes)&page=2.5'), null)
})

test('a location ignores unrelated query parameters', () => {
  assert.deepEqual(
    parseReadingLocation('?q=heart&subject=Medicine%20(Full%20Notes)&page=7'),
    { subject: 'Medicine (Full Notes)', page: 7 },
  )
})

test('there is no stored position before one is saved', async () => {
  const { status, body, headers } = await read()
  assert.equal(status, 200)
  assert.equal(body.progress, null)
  assert.equal(headers.get('cache-control'), 'private, no-store')
})

test('saving a position returns it on the next read', async () => {
  const saved = await write({ subject: 'Medicine (Full Notes)', page: 228 })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.saved, true)

  const { body } = await read()
  assert.equal(body.progress.subject, 'Medicine (Full Notes)')
  assert.equal(body.progress.page, 228)
})

test('a newer position replaces the previous one', async () => {
  await write({ subject: 'Medicine (Full Notes)', page: 400 })
  const { body } = await read()
  assert.equal(body.progress.page, 400)

  await write({ subject: 'Surgery (Full Notes)', page: 12 })
  const after = await read()
  assert.equal(after.body.progress.subject, 'Surgery (Full Notes)')
  assert.equal(after.body.progress.page, 12)
})

test('invalid positions are refused rather than stored', async () => {
  for (const body of [
    { subject: 'Medicine (Full Notes)', page: 0 },
    { subject: 'Medicine (Full Notes)', page: -3 },
    { subject: 'Medicine (Full Notes)', page: 'later' },
    { subject: 'Medicine (Full Notes)', page: 20001 },
    { subject: '', page: 4 },
    { subject: 'x'.repeat(121), page: 4 },
    { page: 4 },
  ]) {
    const refused = await write(body)
    assert.equal(refused.status, 400, `expected 400 for ${JSON.stringify(body)}`)
  }
  const { body } = await read()
  assert.equal(body.progress.page, 12, 'a refused write must not overwrite the stored position')
})
