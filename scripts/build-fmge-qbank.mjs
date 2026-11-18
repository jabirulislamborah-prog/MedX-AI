#!/usr/bin/env node
// Converts the standalone FMGE Microbiology PYQ quiz page into the question-bank
// JSON this app serves. The page embeds its questions as `const QUESTIONS = [...]`;
// this keeps that array as the source of truth and only reshapes it.
//
// Usage: node scripts/build-fmge-qbank.mjs [input.html] [output.json]
import { readFile, writeFile } from 'node:fs/promises'

const SOURCE = process.argv[2]
  || '/Users/jabirul/Downloads/ubersuggest/fmge_microbiology_pyq_quiz_bank_2018_2026_official_session_recalls.html'
const OUTPUT = process.argv[3] || 'lib/data/extracted/qbank/microbiology-pyq.json'
const SUBJECT = 'Microbiology PYQ'
const LETTERS = ['a', 'b', 'c', 'd']
const EXPECTED = 138

const html = await readFile(SOURCE, 'utf8')
const start = html.indexOf('const QUESTIONS = ')
const end = html.indexOf('\n];', start)
if (start < 0 || end < 0) throw new Error('No QUESTIONS array found in the page.')

const embedded = JSON.parse(html.slice(start + 'const QUESTIONS = '.length, end) + ']')
if (!Array.isArray(embedded)) throw new Error('QUESTIONS is not an array.')

const seenIds = new Set()
const seenText = new Set()
let repeats = 0

const questions = embedded.map(item => {
  const label = `question ${item?.id}`
  if (!Number.isInteger(item?.id)) throw new Error(`${label}: missing numeric id.`)
  if (seenIds.has(item.id)) throw new Error(`${label}: duplicate id.`)
  seenIds.add(item.id)

  if (typeof item.q !== 'string' || !item.q.trim()) throw new Error(`${label}: empty question text.`)
  if (typeof item.exp !== 'string' || !item.exp.trim()) throw new Error(`${label}: empty explanation.`)
  if (!Array.isArray(item.options) || item.options.length !== 4) throw new Error(`${label}: expected 4 options.`)
  if (item.options.some(option => typeof option !== 'string' || !option.trim())) {
    throw new Error(`${label}: empty option text.`)
  }
  if (!Number.isInteger(item.ans) || item.ans < 0 || item.ans > 3) throw new Error(`${label}: answer index out of range.`)
  if (typeof item.session !== 'string' || !item.session.trim()) throw new Error(`${label}: missing session.`)

  const text = item.q.trim()
  if (seenText.has(text)) repeats += 1
  seenText.add(text)

  const options = item.options.map((option, index) => ({ id: LETTERS[index], text: option.trim() }))

  return {
    id: `microbiology-pyq-${item.id}`,
    subject: SUBJECT,
    topic: (item.subtopic || item.category || '').trim() || null,
    exam: 'FMGE',
    source: item.session.trim(),
    source_page: null,
    difficulty: null,
    question: text,
    options,
    correct: LETTERS[item.ans],
    answer_text: options[item.ans].text,
    explanation: item.exp.trim(),
  }
})

if (questions.length !== EXPECTED) {
  throw new Error(`Expected ${EXPECTED} questions, found ${questions.length}. Update QBANKS in app/api/curated-text/route.js if this is intended.`)
}
if (repeats > 0) console.warn(`warning: ${repeats} question(s) repeat text from an earlier question.`)

await writeFile(OUTPUT, `${JSON.stringify(questions, null, 2)}\n`, 'utf8')

const sessions = new Map()
for (const item of embedded) sessions.set(item.session, (sessions.get(item.session) || 0) + 1)
console.log(`wrote ${questions.length} questions to ${OUTPUT}`)
console.log(`sessions: ${[...sessions.keys()].sort().join(', ')}`)
