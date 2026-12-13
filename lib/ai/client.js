import {
  AIUnavailableError,
  EMBEDDING_DIMENSIONS,
  runChat,
  runEmbedding,
} from './registry'

export { AIUnavailableError, EMBEDDING_DIMENSIONS }

const JSON_INSTRUCTION =
  'Respond ONLY with valid JSON. No markdown code fences, no explanation, no extra text — just the raw JSON object.'

function parseJSONResponse(rawText) {
  let text = String(rawText || '').trim()
  text = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim()
  const jsonMatch = text.match(/(\{[\s\S]*\}|\[[\s\S]*\])/)
  if (jsonMatch) text = jsonMatch[0]
  try {
    return JSON.parse(text)
  } catch {
    const error = new Error(`AI returned invalid JSON: ${text.slice(0, 160)}`)
    error.code = 'AI_INVALID_JSON'
    throw error
  }
}

// ===== JSON generation =====
export async function generateJSON(prompt, systemPrompt = '', options = {}) {
  const result = await runChat({
    messages: [{ role: 'user', content: `${prompt}\n\n${JSON_INSTRUCTION}` }],
    systemPrompt,
    mode: 'complete',
    ...options,
  })
  return parseJSONResponse(result.text)
}

// ===== Plain-text generation (non-streaming fallback) =====
export async function generateText(prompt, systemPrompt = '', options = {}) {
  const result = await runChat({
    messages: [{ role: 'user', content: prompt }],
    systemPrompt,
    mode: 'complete',
    ...options,
  })
  return result.text
}

// ===== Streaming =====
// Async generators cannot be driven directly from a callback, so the provider
// stream is consumed into a small queue that the generator drains.
export async function* generateStream(prompt, systemPrompt = '', options = {}) {
  const queue = []
  let finished = false
  let failure = null
  let wake = null

  const notify = () => {
    if (wake) {
      const resume = wake
      wake = null
      resume()
    }
  }

  runChat({
    messages: [{ role: 'user', content: prompt }],
    systemPrompt,
    mode: 'stream',
    ...options,
    onDelta: (chunk) => {
      queue.push(chunk)
      notify()
    },
  })
    .then(() => {
      finished = true
      notify()
    })
    .catch((error) => {
      failure = error
      finished = true
      notify()
    })

  while (!finished || queue.length > 0) {
    if (queue.length > 0) {
      yield queue.shift()
      continue
    }
    if (failure) break
    if (finished) break
    await new Promise((resolve) => { wake = resolve })
  }

  if (failure) throw failure
}

// ===== Embeddings =====
export async function generateEmbedding(text, options = {}) {
  const result = await runEmbedding(text, options)
  return result.embedding
}

// ===== Medical Search Utilities =====
export async function searchMedicalConditions(query) {
  try {
    const res = await fetch(
      `https://clinicaltables.nlm.nih.gov/api/conditions/v3/search?df=description&terms=${encodeURIComponent(query)}&maxList=10`
    )
    const data = await res.json()
    return data.results || []
  } catch (e) {
    console.error('Clinical tables search failed:', e.message)
    return []
  }
}

export async function searchProcedures(query) {
  try {
    const res = await fetch(
      `https://clinicaltables.nlm.nih.gov/api/procedures/v3/search?df=description&terms=${encodeURIComponent(query)}&maxList=10`
    )
    const data = await res.json()
    return data.results || []
  } catch (e) {
    console.error('Clinical tables search failed:', e.message)
    return []
  }
}
