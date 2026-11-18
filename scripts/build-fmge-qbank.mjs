#!/usr/bin/env node
// Converts a standalone FMGE PYQ quiz page into the question-bank JSON this app
// serves. Such a page embeds its questions as `const QUESTIONS = [...]`; this
// keeps that array as the source of truth and only reshapes it.
//
// Usage: node scripts/build-fmge-qbank.mjs <input.html> <subject> <output.json>
// Example:
//   node scripts/build-fmge-qbank.mjs \
//     ~/Downloads/ubersuggest/fmge_pathology_pyq_quiz_bank_2018_2026_official_session_recalls.html \
//     "Pathology PYQ" lib/data/extracted/qbank/pathology-pyq.json
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const [SOURCE, SUBJECT, OUTPUT] = process.argv.slice(2)
if (!SOURCE || !SUBJECT || !OUTPUT) {
  console.error('usage: node scripts/build-fmge-qbank.mjs <input.html> <subject> <output.json>')
  process.exit(1)
}

const LETTERS = ['a', 'b', 'c', 'd']
const SLUG = SUBJECT.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// The array literal is found by bracket matching rather than by assuming the
// page's whitespace, since the pages do not all format the declaration alike.
function extractArray(html, marker) {
  const at = html.indexOf(marker)
  if (at < 0) throw new Error(`No ${marker} declaration found in the page.`)
  const start = html.indexOf('[', at)
  if (start < 0) throw new Error(`No array literal after ${marker}.`)
  let depth = 0
  let quote = ''
  let escaped = false
  for (let index = start; index < html.length; index += 1) {
    const char = html[index]
    if (quote) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === quote) quote = ''
      continue
    }
    if (char === '"' || char === "'" || char === '`') quote = char
    else if (char === '[') depth += 1
    else if (char === ']') {
      depth -= 1
      if (depth === 0) return html.slice(start, index + 1)
    }
  }
  throw new Error('Unterminated array literal.')
}

const html = await readFile(SOURCE, 'utf8')
const embedded = JSON.parse(extractArray(html, 'const QUESTIONS ='))
if (!Array.isArray(embedded) || embedded.length === 0) throw new Error('QUESTIONS is not a non-empty array.')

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
    id: `${SLUG}-${item.id}`,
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

if (repeats > 0) console.warn(`warning: ${repeats} question(s) repeat text from an earlier question.`)

await writeFile(OUTPUT, `${JSON.stringify(questions, null, 2)}\n`, 'utf8')

const sessions = new Map()
for (const item of embedded) sessions.set(item.session, (sessions.get(item.session) || 0) + 1)
console.log(`wrote ${questions.length} questions to ${OUTPUT}`)
console.log(`sessions: ${[...sessions.keys()].sort().join(', ')}`)
console.log(`QBANKS entry: '${SUBJECT}': { file: '${path.basename(OUTPUT)}', count: ${questions.length} },`)
