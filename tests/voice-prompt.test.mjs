// Voice mode speaks its replies aloud, so the prompt must stay short and the
// sentence splitter must keep every utterance small (Chrome cuts off long ones).
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const { VOICE_SYSTEM, VOICE_GREETING, VOICE_MAX_WORDS } = await import(
  pathToFileURL(path.join(process.cwd(), 'lib/ai/prompts.js')).href
)
const { splitSentences, cleanForSpeech } = await import(
  pathToFileURL(path.join(process.cwd(), 'lib/voice/speech.js')).href
)

test('voice replies are capped at sixty spoken words', () => {
  assert.equal(VOICE_MAX_WORDS, 60)
  assert.match(VOICE_SYSTEM, /under 60 words/)
  assert.match(VOICE_SYSTEM, /No markdown/)
})

test('the spoken greeting keeps the educational disclaimer', () => {
  const greeting = VOICE_GREETING({ weak: [] })
  assert.match(greeting, /Educational only/)
  assert.ok(greeting.length < 400, 'greeting should stay short enough to speak in one turn')
})

test('the greeting names the weakest topic when there is one', () => {
  const greeting = VOICE_GREETING({ weak: [{ subject: 'Pathology', topic: 'Renal' }] })
  assert.match(greeting, /Renal/)
  assert.match(greeting, /Pathology/)
})

test('markdown is stripped before speaking', () => {
  assert.equal(cleanForSpeech('**Renal** failure\n- treat it'), 'Renal failure treat it')
  assert.equal(cleanForSpeech('```js\ncode\n```'), '')
})

test('long text is split into speakable sentences', () => {
  const text = 'First sentence here. Second one follows! Third?'
  assert.deepEqual(splitSentences(text), ['First sentence here.', 'Second one follows!', 'Third?'])
  assert.deepEqual(splitSentences(''), [])
  assert.deepEqual(splitSentences('no terminator'), ['no terminator'])
})
