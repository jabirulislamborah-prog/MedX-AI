import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { apiLimiter } from '@/lib/security/rate-limit'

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
  Psychiatry: { file: 'psychiatry.json', count: 428 },
  Physiology: { file: 'physiology.json', count: 890 },
  Pharmacology: { file: 'pharmacology.json', count: 1277 },
}
const cached = new Map()
// Publication stays the owner's decision: nothing opens until this is set.
const isPublished = process.env.CURATED_TEXT_LIBRARY_REVIEWED === 'true'
const UNREADABLE_RE = /\[No readable text detected/g

async function authorize() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { response: Response.json({ error: 'Unauthorized' }, { status: 401 }) }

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

// Counted from the file itself, so the flag cannot drift away from what the
// library actually contains after a repair.
async function unresolvedPageCount(subject) {
  const key = `u:${subject}`
  if (!cached.has(key)) {
    const text = await readFile(path.join(DATA_ROOT, 'notes', NOTES[subject].file), 'utf8')
    cached.set(key, (text.match(UNREADABLE_RE) || []).length)
  }
  return cached.get(key)
}

// Every entry carries its own gate state, filled from its file the first time
// the source is asked about: `unresolved` is the number of pages OCR could not
// read and `held` is whether that share is above the mechanical tolerance. Both
// live on the entry, so the gate is per-source, and both are read back from the
// file rather than declared by hand, so neither can go stale. This says nothing
// about medical accuracy: a source that opens is readable, not reviewed.
async function sourceState(subject) {
  const entry = NOTES[subject]
  if (!Object.hasOwn(entry, 'held')) {
    const unresolved = await unresolvedPageCount(subject)
    entry.unresolved = unresolved
    entry.held = unresolved / entry.pages > UNREADABLE_TOLERANCE
  }
  return entry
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
    if (!cached.has('catalog')) {
      const notes = []
      for (const name of Object.keys(NOTES)) {
        const item = await sourceState(name)
        notes.push({
          subject: name,
          pages: item.pages,
          kind: item.kind,
          held: item.held,
          unresolved: item.unresolved,
          releasedReason: item.held ? RELEASED_WITH_REASON.get(name) ?? null : null,
        })
      }
      cached.set('catalog', notes)
    }
    return json({
      notes: cached.get('catalog'),
      questionBanks: Object.entries(QBANKS).map(([name, item]) => ({ subject: name, questions: item.count })),
      published: isPublished,
    })
  }

  if (type === 'notes') {
    if (!Object.hasOwn(NOTES, subject)) return json({ error: 'Choose a valid notes subject.' }, 400)
    if (!isPublished) return json({ error: 'This text library is not published yet.' }, 403)
    const source = await sourceState(subject)
    if (source.held && !RELEASED_WITH_REASON.has(subject)) {
      return json({
        error: `This source is held: ${source.unresolved} of ${source.pages} pages could not be read, which is above the ${UNREADABLE_TOLERANCE * 100}% review threshold.`,
      }, 403)
    }
    const page = Number(params.get('page') || 1)
    if (!Number.isInteger(page) || page < 1 || page > NOTES[subject].pages) return json({ error: 'Page is out of range.' }, 400)
    const pages = await loadNotePages(subject)
    const result = pages.find(item => item.page === page)
    if (!result) return json({ error: 'This OCR page is missing from the extracted text.' }, 404)
    return json({ subject, page, totalPages: pages.length, text: result.text })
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
  const { response } = await authorize()
  if (response) return response

  let body
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Invalid request body.' }, 400)
  }

  const { subject, question_id: questionId, selected_option_id: selectedOptionId } = body || {}
  if (!Object.hasOwn(QBANKS, subject) || typeof questionId !== 'string' || typeof selectedOptionId !== 'string') {
    return json({ error: 'Choose a valid question and answer.' }, 400)
  }
  if (!isPublished) return json({ error: 'These extracted questions are not published yet.' }, 403)
  const questions = await loadJson(subject)
  const question = questions.find(item => item.id === questionId)
  if (!question) return json({ error: 'Question not found.' }, 404)
  if (!question.options.some(option => option.id === selectedOptionId)) return json({ error: 'Invalid answer option.' }, 400)

  return json({
    is_correct: selectedOptionId === question.correct,
    correct_option_id: question.correct,
    explanation: question.explanation,
    answer_text: question.answer_text,
  })
}
