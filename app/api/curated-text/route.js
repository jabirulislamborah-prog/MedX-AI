import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { apiLimiter } from '@/lib/security/rate-limit'
import { validateNumber } from '@/lib/security/validation'
import { recordStudyAttempt } from '@/lib/coach/record'

export const runtime = 'nodejs'

const DATA_ROOT = path.join(process.cwd(), 'lib/data/extracted')

// Each subject ships two sources: the full textbook and its rapid-revision
// companion. Every key therefore carries an explicit suffix, so no bare name
// can silently mean a 107-page revision while another means a 2,800-page book.
const NOTES = {
  'Anatomy (Full Notes)': { file: 'anatomy_full_notes.txt', pages: 1992, kind: 'full' },
  'Anatomy Rapid Revision': { file: 'anatomy.txt', pages: 107, kind: 'rapid' },
  'Anaesthesia (Full Notes)': { file: 'anaesthesia.txt', pages: 601, kind: 'full' },
  'Anaesthesia Rapid Revision': { file: 'anaesthesia_rapid_revision.txt', pages: 55, kind: 'rapid' },
  'Biochemistry (Full Notes)': { file: 'biochemistry.txt', pages: 959, kind: 'full' },
  'Biochemistry Rapid Revision': { file: 'biochemistry_rapid_revision.txt', pages: 123, kind: 'rapid' },
  'Dermatology (Full Notes)': { file: 'dermatology.txt', pages: 1011, kind: 'full' },
  'Dermatology Rapid Revision': { file: 'dermatology_rapid_revision.txt', pages: 179, kind: 'rapid' },
  'ENT (Full Notes)': { file: 'ent.txt', pages: 1171, kind: 'full' },
  'ENT Rapid Revision': { file: 'ent_rapid_revision.txt', pages: 204, kind: 'rapid' },
  'Forensic Medicine (Full Notes)': { file: 'forensic_medicine.txt', pages: 996, kind: 'full' },
  'Forensic Medicine Rapid Revision': { file: 'forensic_medicine_rapid_revision.txt', pages: 216, kind: 'rapid' },
  'Gynaecology & Obstetrics (Full Notes)': { file: 'gynaecology_obstetrics.txt', pages: 1867, kind: 'full' },
  'Gynaecology & Obstetrics Rapid Revision': { file: 'gynaecology_obstetrics_rapid_revision.txt', pages: 220, kind: 'rapid' },
  'Medicine (Full Notes)': { file: 'medicine.txt', pages: 2800, kind: 'full' },
  'Medicine Rapid Revision': { file: 'medicine_rapid_revision.txt', pages: 188, kind: 'rapid' },
  'Microbiology (Full Notes)': { file: 'microbiology_full_notes.txt', pages: 1869, kind: 'full' },
  'Microbiology Rapid Revision': { file: 'microbiology.txt', pages: 190, kind: 'rapid' },
  'Ophthalmology (Full Notes)': { file: 'ophthalmology.txt', pages: 1411, kind: 'full' },
  'Ophthalmology Rapid Revision': { file: 'ophthalmology_rapid_revision.txt', pages: 118, kind: 'rapid' },
  'Orthopaedics (Full Notes)': { file: 'orthopaedics_full_notes.txt', pages: 1397, kind: 'full' },
  'Orthopaedics Rapid Revision': { file: 'orthopaedics_rapid_revision.txt', pages: 111, kind: 'rapid' },
  'Pathology (Full Notes)': { file: 'pathology_full_notes.txt', pages: 2118, kind: 'full' },
  'Pathology Rapid Revision': { file: 'pathology.txt', pages: 209, kind: 'rapid' },
  'Pediatrics (Full Notes)': { file: 'pediatrics_full_notes.txt', pages: 1313, kind: 'full' },
  'Pediatrics Rapid Revision': { file: 'pediatrics_rapid_revision.txt', pages: 142, kind: 'rapid' },
  'Pharmacology (Full Notes)': { file: 'pharmacology_full_notes.txt', pages: 1455, kind: 'full' },
  'Pharmacology Rapid Revision': { file: 'pharmacology.txt', pages: 239, kind: 'rapid' },
  'Physiology (Full Notes)': { file: 'physiology_full_notes.txt', pages: 1165, kind: 'full' },
  'Physiology Rapid Revision': { file: 'physiology.txt', pages: 109, kind: 'rapid' },
  'Psychiatry (Full Notes)': { file: 'psychiatry_full_notes.txt', pages: 522, kind: 'full' },
  'Psychiatry Rapid Revision': { file: 'psychiatry_rapid_revision.txt', pages: 125, kind: 'rapid' },
  'PSM (Full Notes)': { file: 'psm.txt', pages: 1598, kind: 'full' },
  'PSM Rapid Revision': { file: 'psm_rapid_revision.txt', pages: 415, kind: 'rapid' },
  'Radiology (Full Notes)': { file: 'radiology.txt', pages: 1257, kind: 'full' },
  'Radiology Rapid Revision': { file: 'radiology_rapid_revision.txt', pages: 140, kind: 'rapid' },
  'Surgery (Full Notes)': { file: 'surgery.txt', pages: 2841, kind: 'full' },
  'Surgery Rapid Revision': { file: 'surgery_rapid_revision.txt', pages: 424, kind: 'rapid' },
}
const QBANKS = {
  'Anatomy PYQ (Notes)': { file: 'anatomy-pyq-notes.json', count: 80 },
  'Biochemistry PYQ (Notes)': { file: 'biochemistry-pyq-notes.json', count: 229 },
  'Dermatology PYQ (Notes)': { file: 'dermatology-pyq-notes.json', count: 67 },
  'ENT PYQ': { file: 'ent-pyq.json', count: 125 },
  'ENT PYQ (Notes)': { file: 'ent-pyq-notes.json', count: 37 },
  'Medicine PYQ (Notes)': { file: 'medicine-pyq-notes.json', count: 132 },
  'Orthopaedics PYQ (Notes)': { file: 'orthopaedics-pyq-notes.json', count: 48 },
  'Pediatrics PYQ (Notes)': { file: 'pediatrics-pyq-notes.json', count: 130 },
  'Pharmacology PYQ (Notes)': { file: 'pharmacology-pyq-notes.json', count: 391 },
  'Physiology PYQ (Notes)': { file: 'physiology-pyq-notes.json', count: 190 },
  'Psychiatry PYQ (Notes)': { file: 'psychiatry-pyq-notes.json', count: 76 },
  'PSM PYQ (Notes)': { file: 'psm-pyq-notes.json', count: 221 },
  'Radiology PYQ (Notes)': { file: 'radiology-pyq-notes.json', count: 27 },
  'Surgery PYQ (Notes)': { file: 'surgery-pyq-notes.json', count: 124 },
  'Microbiology PYQ': { file: 'microbiology-pyq.json', count: 138 },
  'Pathology PYQ': { file: 'pathology-pyq.json', count: 114 },
  Psychiatry: { file: 'psychiatry.json', count: 428 },
  Physiology: { file: 'physiology.json', count: 890 },
  Pharmacology: { file: 'pharmacology.json', count: 1277 },
}
const cached = new Map()
const UNREADABLE_PREFIX = '[No readable text detected'

// Per-page provenance, measured against each source PDF by
// scripts/build-note-provenance.py: 'n' came from the PDF text layer, 'o' came
// from OCR, 'x' is a page where nothing could be read. The marker in the text
// stays the authority, so a stale file cannot call an unreadable page native.
const PROVENANCE_FILE = path.join(DATA_ROOT, 'notes', 'provenance.json')
const provenance = new Map()

async function provenanceFor(subject) {
  if (!provenance.has('all')) {
    try {
      provenance.set('all', JSON.parse(await readFile(PROVENANCE_FILE, 'utf8')))
    } catch {
      provenance.set('all', {})
    }
  }
  const flags = provenance.get('all')[subject]
  return typeof flags === 'string' && flags.length === NOTES[subject].pages ? flags : null
}
// Publication stays the owner's decision: nothing opens until this is set.
const isPublished = process.env.CURATED_TEXT_LIBRARY_REVIEWED === 'true'
const UNREADABLE_RE = /\[No readable text detected/g

async function authorize() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { response: Response.json({ error: 'Please sign in again.' }, { status: 401 }) }

  const admin = createAdminClient()
  const { data: profile, error } = await admin.from('profiles').select('plan').eq('id', user.id).single()
  if (error) return { response: Response.json({ error: 'Could not verify your study-library access.' }, { status: 503 }) }
  if (!['pro', 'annual', 'all_access'].includes(profile?.plan)) {
    return { response: Response.json({ error: 'A paid study plan is required to access these materials.' }, { status: 403 }) }
  }
  return { user }
}

async function loadJson(subject) {
  if (!cached.has(`q:${subject}`)) {
    const config = QBANKS[subject]
    const questions = JSON.parse(await readFile(path.join(DATA_ROOT, 'qbank', config.file), 'utf8'))
    if (!Array.isArray(questions) || questions.length !== config.count) throw new Error(`Unexpected extracted question count for ${subject}.`)
    cached.set(`q:${subject}`, questions)
  }
  return cached.get(`q:${subject}`)
}

async function loadNotePages(subject) {
  if (!cached.has(`n:${subject}`)) {
    const { file } = NOTES[subject]
    const text = await readFile(path.join(DATA_ROOT, 'notes', file), 'utf8')
    const markers = [...text.matchAll(/^## Page (\d+)\s*$/gm)]
    const pages = markers.map((marker, index) => ({
      page: Number(marker[1]),
      text: text.slice(marker.index + marker[0].length, markers[index + 1]?.index ?? text.length).trim(),
    }))
    if (pages.length !== NOTES[subject].pages) throw new Error(`Unexpected extracted page count for ${subject}.`)
    cached.set(`n:${subject}`, pages)
  }
  return cached.get(`n:${subject}`)
}

// A source is held only when an appreciable share of its pages could not be
// read. Pages that are pure diagrams have no text to recover, so a handful of
// them must not shut a whole book; the individual pages still carry their
// marker in the reader.
const UNREADABLE_TOLERANCE = 0.02

// Sources the owner explicitly chose to release despite the mechanical gate,
// each with the reason it was judged acceptable to serve. This lifts the refusal
// for that one source and nothing else: the unreadable pages stay marked in the
// text and stay counted in the catalog. Delete an entry to hold it again.
const RELEASED_WITH_REASON = new Map([
  [
    'Orthopaedics (Full Notes)',
    'Owner-approved 2026-11-10: the smallest gap of the held sources at 31 of 1397 pages (2.2%, one blank page per 45), and the subject has no other textbook in the library. Re-held if re-OCR cuts the count enough to clear the 2% gate on its own.',
  ],
])

// Each entry carries its own gate state, counted from its file the first time
// that source is asked about and cached on the entry: `unresolved` pages and
// the `held` flag they imply. Nothing is declared by hand, so the flag cannot
// drift from the text the library actually ships. Readable is not reviewed:
// this measures extraction quality, not clinical accuracy.
async function sourceState(subject) {
  const entry = NOTES[subject]
  if (entry.held === undefined) {
    const text = await readFile(path.join(DATA_ROOT, 'notes', entry.file), 'utf8')
    entry.unresolved = (text.match(UNREADABLE_RE) || []).length
    entry.held = entry.unresolved / entry.pages > UNREADABLE_TOLERANCE
  }
  return entry
}

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Count the matches a pattern makes in one page and note where the first one
// starts, so a snippet can be cut around it.
function scan(text, pattern) {
  pattern.lastIndex = 0
  let count = 0
  let first = -1
  let match
  while ((match = pattern.exec(text)) !== null) {
    if (first < 0) first = match.index
    count += 1
  }
  return { count, first }
}

function snippetAround(text, index) {
  const start = Math.max(0, index - 90)
  const end = Math.min(text.length, index + 150)
  const body = text.slice(start, end).replace(/\s+/g, ' ').trim()
  return `${start > 0 ? '… ' : ''}${body}${end < text.length ? ' …' : ''}`
}

// A contents list is derived, not published: it reads the first line of each
// page, keeps lines that look like a heading, and keeps one entry per run. A
// line qualifies when it repeats as a running header or carries a topic
// delimiter, which is what separates a heading from the prose under it.
const CONTENT_PREFIX = /^(?:Q\s?\d|Correct Answer|Explanation|Ans\b|Reference|INDEX|Table|Fig|Note\b|PREP\s)/i
const NOISE_CHARS = /[@/\\_|<>{}]/
const BULLET_PREFIX = /^[¢©«*\-–—•·\u2018\u2019\u2022\s]+/u

function headingOf(text) {
  const firstLine = text.split('\n').map(line => line.trim()).find(Boolean) || ''
  const line = firstLine.replace(BULLET_PREFIX, '').trim()
  if (line.length < 3 || line.length > 90) return ''
  if (line.startsWith(UNREADABLE_PREFIX) || CONTENT_PREFIX.test(line) || NOISE_CHARS.test(line)) return ''
  if (/[.?:;,)]$/.test(line)) return ''
  const words = line.split(/\s+/)
  if (words.length > 12) return ''
  const dense = line.replace(/\s+/g, '')
  const letters = [...dense].filter(char => /\p{L}/u.test(char)).length
  if (!dense.length || letters < dense.length * 0.55) return ''
  if (line === line.toUpperCase() && words.length <= 4) return ''
  return line
}

async function contentsFor(subject) {
  const key = `c:${subject}`
  if (!cached.has(key)) {
    const headings = (await loadNotePages(subject)).map(page => ({ page: page.page, heading: headingOf(page.text) }))
    const counts = new Map()
    for (const { heading } of headings) {
      if (heading) counts.set(heading.toLowerCase(), (counts.get(heading.toLowerCase()) || 0) + 1)
    }
    const entries = []
    let previous = ''
    for (const { page, heading } of headings) {
      if (!heading) continue
      const title = heading.toLowerCase()
      if ((counts.get(title) || 0) < 2 && !/[-–]/.test(heading)) continue
      if (title === previous) continue
      entries.push({ title: heading, page })
      previous = title
    }
    cached.set(key, entries)
  }
  return cached.get(key)
}

// One refusal path for every text endpoint, so a held source cannot be
// described through a side door such as its contents list.
async function gateResponse(subject) {
  const source = await sourceState(subject)
  if (!source.held || RELEASED_WITH_REASON.has(subject)) return null
  return json({
    error: `This source is held: ${source.unresolved} of ${source.pages} pages could not be read, which is above the ${UNREADABLE_TOLERANCE * 100}% review threshold.`,
  }, 403)
}

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export async function GET(request) {
  const limited = await apiLimiter(request)
  if (limited) return limited
  const { response } = await authorize()
  if (response) return response

  const params = new URL(request.url).searchParams
  const type = params.get('type') || 'catalog'
  const subject = params.get('subject')

  if (type === 'catalog') {
    // Projected from the entries on each request; the measurement itself is
    // cached on the entry, so this costs no reads and cannot lag behind it.
    const notes = []
    for (const name of Object.keys(NOTES)) {
      const { pages, kind, held, unresolved } = await sourceState(name)
      notes.push({
        subject: name,
        pages,
        kind,
        held,
        unresolved,
        releasedReason: held ? RELEASED_WITH_REASON.get(name) ?? null : null,
      })
    }
    return json({
      notes,
      questionBanks: Object.entries(QBANKS).map(([name, item]) => ({ subject: name, questions: item.count })),
      published: isPublished,
    })
  }

  if (type === 'notes') {
    if (!Object.hasOwn(NOTES, subject)) return json({ error: 'Choose a valid notes subject.' }, 400)
    if (!isPublished) return json({ error: 'This text library is not published yet.' }, 403)
    const refused = await gateResponse(subject)
    if (refused) return refused
    const page = Number(params.get('page') || 1)
    if (!Number.isInteger(page) || page < 1 || page > NOTES[subject].pages) return json({ error: 'Page is out of range.' }, 400)
    const pages = await loadNotePages(subject)
    const result = pages.find(item => item.page === page)
    if (!result) return json({ error: 'This OCR page is missing from the extracted text.' }, 404)

    const unreadablePages = pages
      .filter(item => item.text.startsWith(UNREADABLE_PREFIX))
      .map(item => item.page)
    const flags = await provenanceFor(subject)
    const flag = flags?.[page - 1]
    const provenanceOfPage = result.text.startsWith(UNREADABLE_PREFIX)
      ? 'unreadable'
      : flag === 'n' ? 'native' : flag === 'o' ? 'ocr' : 'unknown'

    return json({ subject, page, totalPages: pages.length, text: result.text, provenance: provenanceOfPage, unreadablePages })
  }

  if (type === 'contents') {
    if (!Object.hasOwn(NOTES, subject)) return json({ error: 'Choose a valid notes subject.' }, 400)
    if (!isPublished) return json({ error: 'This text library is not published yet.' }, 403)
    const refused = await gateResponse(subject)
    if (refused) return refused
    return json({
      subject,
      derived: true,
      basis: 'the first heading on each page',
      entries: await contentsFor(subject),
    })
  }

  if (type === 'search') {
    if (!isPublished) return json({ error: 'This text library is not published yet.' }, 403)
    const query = (params.get('q') || '').replace(/\s+/g, ' ').trim()
    const terms = [...new Set(query.toLowerCase().split(' ').filter(term => term.length >= 3))].slice(0, 6)
    if (terms.length === 0) return json({ error: 'Search for a word of at least three letters.' }, 400)

    // The index is the page list loadNotePages already parses and caches, so a
    // hit always points at text the reader can serve and no prebuilt artifact
    // can outlive a repair. Held sources are skipped before their pages are
    // read: their words reach no result, no snippet and no count. A released
    // source is searched, because the reader serves it.
    const patterns = terms.map(term => new RegExp(escapeRegExp(term), 'gi'))
    const phrase = terms.length > 1 ? new RegExp(terms.map(escapeRegExp).join('\\s+'), 'gi') : patterns[0]
    const held = []
    const hits = []

    for (const name of Object.keys(NOTES)) {
      const source = await sourceState(name)
      if (source.held && !RELEASED_WITH_REASON.has(name)) {
        held.push(name)
        continue
      }
      for (const page of await loadNotePages(name)) {
        if (page.text.startsWith(UNREADABLE_PREFIX)) continue
        patterns[0].lastIndex = 0
        if (!patterns[0].test(page.text)) continue
        const termScans = patterns.map(pattern => scan(page.text, pattern))
        if (termScans.some(result => result.count === 0)) continue
        hits.push({
          subject: name,
          page: page.page,
          exact: terms.length > 1 ? scan(page.text, phrase).count : termScans[0].count,
          occurrences: termScans.reduce((sum, result) => sum + result.count, 0),
          snippet: snippetAround(page.text, Math.min(...termScans.map(result => result.first))),
        })
      }
    }

    // Pages that contain the whole phrase rank first, then by how often the
    // words appear, so a search answers with the page that answers the query.
    hits.sort((a, b) => b.exact - a.exact || b.occurrences - a.occurrences || a.subject.localeCompare(b.subject) || a.page - b.page)
    return json({
      query,
      matched: hits.length,
      sources: new Set(hits.map(hit => hit.subject)).size,
      results: hits.slice(0, 40),
      heldExcluded: held,
    })
  }

  if (type === 'questions') {
    if (!Object.hasOwn(QBANKS, subject)) return json({ error: 'Choose a valid question-bank subject.' }, 400)
    if (!isPublished) return json({ error: 'These extracted questions are not published yet.' }, 403)
    const allQuestions = await loadJson(subject)
    const questions = [...allQuestions].sort(() => Math.random() - 0.5).slice(0, 20).map(item => ({
      id: item.id,
      subject: item.subject,
      source: item.source,
      source_page: item.source_page,
      difficulty: item.difficulty,
      question: item.question,
      options: item.options.map(({ id, text }) => ({ id, text })),
    }))
    return json({ subject, totalQuestions: allQuestions.length, questions })
  }

  return json({ error: 'Unknown text-library request.' }, 400)
}

export async function POST(request) {
  const limited = await apiLimiter(request)
  if (limited) return limited
  const { user, response } = await authorize()
  if (response) return response

  let body
  try {
    body = await request.json()
  } catch {
    return json({ error: "That didn't go through. Refresh the page and try again." }, 400)
  }

  const { subject, question_id: questionId, selected_option_id: selectedOptionId, time_taken_ms: timeTakenMs } = body || {}
  if (!Object.hasOwn(QBANKS, subject) || typeof questionId !== 'string' || typeof selectedOptionId !== 'string') {
    return json({ error: 'Choose a valid question and answer.' }, 400)
  }
  let timeTaken = 0
  if (timeTakenMs !== undefined) {
    const timeCheck = validateNumber(timeTakenMs, { min: 0, max: 600000, name: 'Time' })
    if (!timeCheck.valid) return json({ error: timeCheck.error }, 400)
    timeTaken = timeCheck.sanitized
  }
  if (!isPublished) return json({ error: 'These extracted questions are not published yet.' }, 403)
  const questions = await loadJson(subject)
  const question = questions.find(item => item.id === questionId)
  if (!question) return json({ error: 'Question not found.' }, 404)
  if (!question.options.some(option => option.id === selectedOptionId)) return json({ error: 'Invalid answer option.' }, 400)

  const isCorrect = selectedOptionId === question.correct

  // Remember the attempt for the coach. PYQ banks are high-yield material, so
  // they weigh slightly more when ranking what to study first. A memory write
  // must never fail the answer itself.
  await recordStudyAttempt(createAdminClient(), {
    userId: user.id,
    source: 'curated',
    subject,
    topic: question.topic || subject,
    exam: question.exam || null,
    questionKey: question.id,
    isCorrect,
    highYield: true,
    timeTakenMs: timeTaken,
  })

  return json({
    is_correct: isCorrect,
    correct_option_id: question.correct,
    explanation: question.explanation,
    answer_text: question.answer_text,
  })
}
