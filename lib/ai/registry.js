// Provider registry for the AI layer.
//
// Responsibilities:
//  - Discover which chat/embedding models each configured key can actually use.
//  - Classify provider failures (auth, model_not_found, quota, timeout, ...) and
//    fall back by reason instead of blindly trying every provider.
//  - Record last-success/last-failure per provider for the health endpoint.
//  - Return typed diagnostics (AIUnavailableError) so callers can degrade loudly.
//
// The registry is intentionally dependency-free so it can be unit tested with an
// injected fetch implementation.

const DISCOVERY_TTL_MS = 10 * 60_000
const DISCOVERY_FAILURE_TTL_MS = 60_000
const DISCOVERY_TIMEOUT_MS = 8_000
const CHAT_TIMEOUT_MS = 30_000
const STREAM_IDLE_MS = 20_000
const EMBEDDING_TIMEOUT_MS = 20_000

export const EMBEDDING_DIMENSIONS = 768

const CHAT_EXCLUDE = /embed|whisper|tts|audio|speech|transcri|rerank|moderation|guard|imagen|veo|image|aqa|orpheus/i

export class ProviderHTTPError extends Error {
  constructor({ status, body, provider, model }) {
    super(`${provider}${model ? `/${model}` : ''} HTTP ${status}: ${String(body || '').slice(0, 200)}`)
    this.name = 'ProviderHTTPError'
    this.status = status
    this.body = body
    this.provider = provider
    this.model = model
  }
}

export class AIUnavailableError extends Error {
  constructor(code, message, diagnostics = {}) {
    super(message)
    this.name = 'AIUnavailableError'
    this.code = code
    this.diagnostics = diagnostics
  }
}

function randomId() {
  try {
    return globalThis.crypto?.randomUUID?.().replace(/-/g, '').slice(0, 8) || Math.random().toString(36).slice(2, 10)
  } catch {
    return Math.random().toString(36).slice(2, 10)
  }
}

function log(event, fields = {}) {
  const line = `[ai] ${JSON.stringify({ event, ts: new Date().toISOString(), ...fields })}`
  if (event.endsWith('_failure') || event === 'providers_exhausted' || event === 'health_down') console.error(line)
  else console.log(line)
}

// ===== Health state (per warm instance) =====

const health = {
  instanceId: randomId(),
  providers: new Map(),
  chat: {
    successes: 0,
    failures: 0,
    consecutiveFailures: 0,
    lastSuccessAt: null,
    lastProvider: null,
    lastModel: null,
    lastLatencyMs: null,
    lastError: null,
  },
  embeddings: {
    successes: 0,
    failures: 0,
    lastSuccessAt: null,
    lastProvider: null,
    lastModel: null,
    lastError: null,
  },
  rag: { lastFailureAt: null, lastError: null },
}

function providerState(name) {
  if (!health.providers.has(name)) {
    health.providers.set(name, { lastSuccessAt: null, lastModel: null, lastError: null })
  }
  return health.providers.get(name)
}

function recordChatSuccess(provider, model, latencyMs) {
  const at = new Date().toISOString()
  health.chat.successes += 1
  health.chat.consecutiveFailures = 0
  health.chat.lastSuccessAt = at
  health.chat.lastProvider = provider
  health.chat.lastModel = model
  health.chat.lastLatencyMs = latencyMs
  const state = providerState(provider)
  state.lastSuccessAt = at
  state.lastModel = model
  state.lastError = null
}

function recordChatFailure(record) {
  const at = new Date().toISOString()
  const provider = providerState(record.provider)
  provider.lastError = { ...record, at }
  health.chat.failures += 1
  health.chat.consecutiveFailures += 1
  health.chat.lastError = { ...record, at }
}

function recordEmbeddingSuccess(provider, model) {
  const at = new Date().toISOString()
  health.embeddings.successes += 1
  health.embeddings.lastSuccessAt = at
  health.embeddings.lastProvider = provider
  health.embeddings.lastModel = model
  health.embeddings.lastError = null
}

function recordEmbeddingFailure(record) {
  health.embeddings.failures += 1
  health.embeddings.lastError = { ...record, at: new Date().toISOString() }
}

export function recordRagFailure(error) {
  health.rag.lastFailureAt = new Date().toISOString()
  health.rag.lastError = {
    code: error?.code || 'RAG_FAILED',
    message: String(error?.message || '').slice(0, 240),
    attempts: error?.diagnostics?.attempts || [],
  }
}

export function resetAIState() {
  discoveryCache.clear()
  health.providers.clear()
  health.chat = {
    successes: 0,
    failures: 0,
    consecutiveFailures: 0,
    lastSuccessAt: null,
    lastProvider: null,
    lastModel: null,
    lastLatencyMs: null,
    lastError: null,
  }
  health.embeddings = {
    successes: 0,
    failures: 0,
    lastSuccessAt: null,
    lastProvider: null,
    lastModel: null,
    lastError: null,
  }
  health.rag = { lastFailureAt: null, lastError: null }
}

// ===== Error classification =====

export function classifyFailure(error) {
  const status = Number(error?.status) || 0
  const message = String(error?.body || error?.message || '')
  const lower = message.toLowerCase()

  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return 'timeout'
  if (/dimension/.test(lower)) return 'dimension_mismatch'
  if (status === 401) return 'auth'
  if (status === 402) return 'billing_required'
  if (status === 403) {
    // Gateway and provider accounts can be valid while billing is not set up.
    if (/valid credit card|credit card on file|customer_verification_required/i.test(lower)) {
      return 'billing_required'
    }
    // A 403 can be per-model (org block, gated model) or per-project (billing,
    // region). Only the latter should abandon the whole provider.
    if (/blocked at the organization|model.*(?:blocked|not enabled|does not exist)|do not have access to (?:this|the) model|not enabled for (?:this|your) (?:org|organization)/i.test(lower)) {
      return 'model_forbidden'
    }
    return 'access_denied'
  }
  if (status === 404) return 'model_not_found'
  if (status === 429) return /quota|credit|billing/.test(lower) ? 'quota' : 'rate_limit'
  if (status === 400 && /terms acceptance|accept(?:ing)? (?:the )?terms/i.test(lower)) return 'model_forbidden'
  if (status === 400 || status === 422) return 'request_rejected'
  if (status >= 500) return 'provider_error'
  if (!status) {
    if (/fetch failed|network|enotfound|econn|socket|terminated|eai_again/i.test(lower)) return 'network'
    if (/empty response|no content|invalid json|unexpected response/.test(lower)) return 'bad_response'
    return 'unknown'
  }
  return 'request_rejected'
}

// ===== Provider definitions =====

export function buildProviders(env = process.env) {
  const providers = []

  // Vercel AI Gateway is available to deployments through their OIDC token,
  // so a team can use its monthly free credit without copying a provider key
  // into the project. An explicit gateway key still wins when one is set.
  if (env.AI_GATEWAY_API_KEY || env.VERCEL_OIDC_TOKEN) {
    providers.push({
      name: 'vercel-gateway',
      kind: 'openai',
      baseUrl: 'https://ai-gateway.vercel.sh/v1',
      apiKey: env.AI_GATEWAY_API_KEY || env.VERCEL_OIDC_TOKEN,
      modelEnv: env.AI_GATEWAY_MODEL,
      preferred: [
        /^reflection\/beam-free$/i,
        /^nvidia\/nemotron-3\.5-lightning-free$/i,
      ],
      fallbackModels: ['reflection/beam-free', 'nvidia/nemotron-3.5-lightning-free'],
      maxCandidates: 2,
    })
  }

  if (env.GROQ_API_KEY) {
    providers.push({
      name: 'groq',
      kind: 'openai',
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: env.GROQ_API_KEY,
      modelEnv: env.GROQ_MODEL,
      // Groq's catalogue rotates. These are the chat models it lists today;
      // the older llama ids stay last in case an organisation still has them.
      preferred: [
        /^openai\/gpt-oss-120b$/i,
        /^openai\/gpt-oss-20b$/i,
        /qwen\/qwen3\.8-27b/i,
        /^allam-2-7b$/i,
        /llama-3\.3-70b-versatile/i,
        /llama-3\.3-70b/i,
        /llama-3\.1-8b-instant/i,
        /llama-3\.1-8b/i,
      ],
      fallbackModels: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'],
      maxCandidates: 3,
    })
  }

  if (env.CEREBRAS_API_KEY) {
    providers.push({
      name: 'cerebras',
      kind: 'openai',
      baseUrl: 'https://api.cerebras.ai/v1',
      apiKey: env.CEREBRAS_API_KEY,
      modelEnv: env.CEREBRAS_MODEL,
      preferred: [
        /^gpt-oss-120b$/i,
        /qwen-3\.8-27b/i,
        /qwen-3-32b/i,
        /llama-3\.3-70b/i,
        /llama3\.1-70b/i,
        /llama-3\.1-8b/i,
        /llama3\.1-8b/i,
      ],
      fallbackModels: ['gpt-oss-120b', 'qwen-3.8-27b'],
      maxCandidates: 3,
    })
  }

  if (env.GEMINI_API_KEY) {
    providers.push({
      name: 'gemini',
      kind: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: env.GEMINI_API_KEY,
      modelEnv: env.GEMINI_MODEL,
      preferred: [
        /^gemini-2\.5-flash$/i,
        /^gemini-2\.0-flash/i,
        /^gemini-2\.5-pro$/i,
        /^gemini-1\.5-flash/i,
        /^gemini-1\.5-pro/i,
      ],
      fallbackModels: ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'],
      maxCandidates: 3,
    })
  }

  if (env.OPENAI_API_KEY) {
    providers.push({
      name: 'openai',
      kind: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: env.OPENAI_API_KEY,
      modelEnv: env.OPENAI_MODEL,
      preferred: [/^gpt-4o-mini$/i, /^gpt-4\.1-mini$/i, /^gpt-4o$/i],
      fallbackModels: ['gpt-4o-mini'],
      maxCandidates: 2,
    })
  }

  if (env.OPENROUTER_API_KEY) {
    providers.push({
      name: 'openrouter',
      kind: 'openai',
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: env.OPENROUTER_API_KEY,
      modelEnv: env.OPENROUTER_MODEL,
      headers: {
        'HTTP-Referer': env.NEXT_PUBLIC_APP_URL || 'https://med-x-ai-eight.vercel.app',
        'X-Title': 'MedDrill',
      },
      preferred: [/llama-3\.3-70b-instruct.*:free/i, /deepseek.*:free/i, /qwen.*:free/i],
      fallbackModels: ['meta-llama/llama-3.3-70b-instruct:free'],
      maxCandidates: 2,
    })
  }

  return providers
}

// ===== Model ranking and discovery =====

function genericModelScore(id) {
  const lower = id.toLowerCase()
  let score = 0
  if (/70b|72b/.test(lower)) score += 100
  else if (/32b|34b/.test(lower)) score += 80
  else if (/27b|24b/.test(lower)) score += 60
  else if (/13b|14b/.test(lower)) score += 40
  else if (/8b|7b|9b/.test(lower)) score += 20
  if (/instruct|versatile|chat/.test(lower)) score += 15
  if (/:free/.test(lower)) score += 5
  if (/preview|experimental|deprecated/.test(lower)) score -= 10
  return score
}

function scoreChatModels(provider, ids) {
  const seen = new Set()
  const scored = []
  for (const raw of ids || []) {
    const id = String(raw || '').trim()
    if (!id || seen.has(id) || CHAT_EXCLUDE.test(id)) continue
    seen.add(id)
    const preferredIndex = (provider.preferred || []).findIndex((re) => re.test(id))
    const score = (preferredIndex >= 0 ? 1000 - preferredIndex * 10 : 0) + genericModelScore(id)
    scored.push({ id, score })
  }
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  return scored.map((entry) => entry.id)
}

export function rankChatModels(provider, ids) {
  return scoreChatModels(provider, ids).slice(0, provider.maxCandidates || 3)
}

const discoveryCache = new Map()

async function fetchWithTimeout(url, options, timeoutMs, fetchImpl) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal })
  } catch (error) {
    if (controller.signal.aborted) {
      const timeout = new Error(`Request timed out after ${timeoutMs}ms`)
      timeout.name = 'TimeoutError'
      throw timeout
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

async function readErrorBody(response) {
  try {
    return (await response.text()).slice(0, 500)
  } catch {
    return ''
  }
}

function normalizeGeminiModel(name) {
  return String(name || '').replace(/^models\//, '').replace(/^publishers\/[^/]+\/models\//, '')
}

async function listOpenAICompatibleModels(provider, fetchImpl) {
  const response = await fetchWithTimeout(
    `${provider.baseUrl}/models`,
    { headers: { Authorization: `Bearer ${provider.apiKey}`, ...(provider.headers || {}) } },
    DISCOVERY_TIMEOUT_MS,
    fetchImpl
  )
  if (!response.ok) {
    throw new ProviderHTTPError({
      status: response.status,
      body: await readErrorBody(response),
      provider: provider.name,
    })
  }
  const data = await response.json()
  const ids = Array.isArray(data?.data) ? data.data.map((model) => model?.id).filter(Boolean) : []
  return {
    all: ids,
    chat: ids,
    embeddings: ids.filter((id) => /embed/i.test(id)),
  }
}

async function listGeminiModels(provider, fetchImpl) {
  const response = await fetchWithTimeout(
    `${provider.baseUrl}/models?key=${encodeURIComponent(provider.apiKey)}&pageSize=100`,
    {},
    DISCOVERY_TIMEOUT_MS,
    fetchImpl
  )
  if (!response.ok) {
    throw new ProviderHTTPError({
      status: response.status,
      body: await readErrorBody(response),
      provider: provider.name,
    })
  }
  const data = await response.json()
  const models = (Array.isArray(data?.models) ? data.models : []).map((model) => ({
    id: normalizeGeminiModel(model?.name),
    methods: Array.isArray(model?.supportedGenerationMethods) ? model.supportedGenerationMethods : [],
  }))
  return {
    all: models.map((model) => model.id),
    chat: models.filter((model) => model.methods.includes('generateContent')).map((model) => model.id),
    embeddings: models.filter((model) => model.methods.includes('embedContent')).map((model) => model.id),
  }
}

export async function discoverProvider(provider, { fetchImpl = globalThis.fetch, force = false } = {}) {
  const cached = discoveryCache.get(provider.name)
  if (!force && cached && Date.now() - cached.at < cached.ttl) return cached

  try {
    const listed = provider.kind === 'gemini'
      ? await listGeminiModels(provider, fetchImpl)
      : await listOpenAICompatibleModels(provider, fetchImpl)

    const ranking = scoreChatModels(provider, listed.chat)
    const entry = {
      ok: true,
      at: Date.now(),
      ttl: DISCOVERY_TTL_MS,
      modelCount: listed.all.length,
      chatModels: ranking.slice(0, provider.maxCandidates || 3),
      ranking,
      allChatModels: listed.chat.filter((id) => !CHAT_EXCLUDE.test(id)),
      embeddingModels: listed.embeddings,
      error: null,
    }
    discoveryCache.set(provider.name, entry)
    log('discovery_ok', {
      provider: provider.name,
      models: entry.modelCount,
      chat_candidates: entry.chatModels,
      embedding_models: entry.embeddingModels.length,
    })
    return entry
  } catch (error) {
    const reason = classifyFailure(error)
    const entry = {
      ok: false,
      at: Date.now(),
      ttl: DISCOVERY_FAILURE_TTL_MS,
      modelCount: 0,
      chatModels: [],
      ranking: [],
      allChatModels: [],
      embeddingModels: [],
      error: {
        reason,
        status: error?.status || null,
        message: String(error?.message || '').slice(0, 240),
      },
    }
    discoveryCache.set(provider.name, entry)
    log('discovery_failure', { provider: provider.name, ...entry.error })
    return entry
  }
}

export async function chatCandidates(provider, { fetchImpl = globalThis.fetch, force = false } = {}) {
  const discovery = await discoverProvider(provider, { fetchImpl, force })
  const candidates = []
  const add = (model, source) => {
    const id = String(model || '').trim()
    if (!id || candidates.some((candidate) => candidate.model === id)) return
    candidates.push({ model: id, source })
  }

  if (provider.modelEnv) add(provider.modelEnv, 'env')
  if (discovery.ok) {
    for (const model of discovery.chatModels) add(model, 'discovered')
  } else {
    for (const model of provider.fallbackModels || []) add(model, 'fallback')
  }

  return { candidates, discovery }
}

// ===== Failure-aware chat execution =====

async function* readSSE(response) {
  if (!response.body) throw new Error('Provider returned no response body')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let idleTimer = null
  let timedOut = false

  const arm = () => {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => {
      timedOut = true
      try { reader.cancel('idle timeout') } catch {}
    }, STREAM_IDLE_MS)
  }
  arm()

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      arm()
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (!payload || payload === '[DONE]') continue
        try {
          yield JSON.parse(payload)
        } catch {
          // Incomplete chunk; the next read completes it.
        }
      }
    }
    const tail = buffer.trim()
    if (tail.startsWith('data:')) {
      const payload = tail.slice(5).trim()
      if (payload && payload !== '[DONE]') {
        try { yield JSON.parse(payload) } catch {}
      }
    }
  } finally {
    clearTimeout(idleTimer)
  }

  if (timedOut) {
    const error = new Error(`Provider stream was idle for ${STREAM_IDLE_MS}ms`)
    error.name = 'TimeoutError'
    throw error
  }
}

function openAIHeaders(provider) {
  return {
    Authorization: `Bearer ${provider.apiKey}`,
    'Content-Type': 'application/json',
    ...(provider.headers || {}),
  }
}

async function completeOpenAICompatible(provider, model, { messages, systemPrompt, fetchImpl }) {
  const payload = {
    model,
    messages: [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      ...messages,
    ],
    temperature: 0.3,
    max_tokens: 4096,
  }
  const response = await fetchWithTimeout(
    `${provider.baseUrl}/chat/completions`,
    { method: 'POST', headers: openAIHeaders(provider), body: JSON.stringify(payload) },
    CHAT_TIMEOUT_MS,
    fetchImpl
  )
  if (!response.ok) {
    throw new ProviderHTTPError({
      status: response.status,
      body: await readErrorBody(response),
      provider: provider.name,
      model,
    })
  }
  const data = await response.json()
  return String(data?.choices?.[0]?.message?.content || '')
}

async function streamOpenAICompatible(provider, model, { messages, systemPrompt, onDelta, fetchImpl }) {
  const payload = {
    model,
    messages: [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      ...messages,
    ],
    temperature: 0.3,
    max_tokens: 2048,
    stream: true,
  }
  const response = await fetchWithTimeout(
    `${provider.baseUrl}/chat/completions`,
    { method: 'POST', headers: openAIHeaders(provider), body: JSON.stringify(payload) },
    CHAT_TIMEOUT_MS,
    fetchImpl
  )
  if (!response.ok) {
    throw new ProviderHTTPError({
      status: response.status,
      body: await readErrorBody(response),
      provider: provider.name,
      model,
    })
  }

  let text = ''
  for await (const event of readSSE(response)) {
    const delta = event?.choices?.[0]?.delta?.content
    if (delta) {
      text += delta
      onDelta?.(delta)
    }
  }
  return text
}

function geminiPayload({ messages, systemPrompt }) {
  return {
    ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
    contents: messages.map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(message.content || '') }],
    })),
    generationConfig: { temperature: 0.3, maxOutputTokens: 4096 },
  }
}

function geminiText(data) {
  return (data?.candidates?.[0]?.content?.parts || [])
    .map((part) => part?.text || '')
    .join('')
}

async function completeGemini(provider, model, { messages, systemPrompt, fetchImpl }) {
  const response = await fetchWithTimeout(
    `${provider.baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(provider.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(geminiPayload({ messages, systemPrompt })),
    },
    CHAT_TIMEOUT_MS,
    fetchImpl
  )
  if (!response.ok) {
    throw new ProviderHTTPError({
      status: response.status,
      body: await readErrorBody(response),
      provider: provider.name,
      model,
    })
  }
  return geminiText(await response.json())
}

async function streamGemini(provider, model, { messages, systemPrompt, onDelta, fetchImpl }) {
  const response = await fetchWithTimeout(
    `${provider.baseUrl}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(provider.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(geminiPayload({ messages, systemPrompt })),
    },
    CHAT_TIMEOUT_MS,
    fetchImpl
  )
  if (!response.ok) {
    throw new ProviderHTTPError({
      status: response.status,
      body: await readErrorBody(response),
      provider: provider.name,
      model,
    })
  }

  let text = ''
  for await (const event of readSSE(response)) {
    const delta = geminiText(event)
    if (delta) {
      text += delta
      onDelta?.(delta)
    }
  }
  return text
}

async function callProvider(provider, model, options) {
  const { mode } = options
  if (provider.kind === 'gemini') {
    return mode === 'stream' ? streamGemini(provider, model, options) : completeGemini(provider, model, options)
  }
  return mode === 'stream'
    ? streamOpenAICompatible(provider, model, options)
    : completeOpenAICompatible(provider, model, options)
}

export async function runChat({
  messages,
  systemPrompt = '',
  mode = 'complete',
  onDelta,
  env = process.env,
  fetchImpl = globalThis.fetch,
} = {}) {
  const requestId = `ai-${randomId()}`
  const startedAt = Date.now()
  const attempts = []
  const providers = buildProviders(env)

  for (const provider of providers) {
    let listing = await chatCandidates(provider, { fetchImpl })
    const tried = new Set()
    let refreshed = false
    let expanded = false

    // If every preferred model is rejected for model-level reasons, try the
    // rest of what this key discovered before moving on to the next provider.
    const appendRemainingRanking = () => {
      if (expanded) return
      expanded = true
      for (const model of listing.discovery?.ranking || []) {
        if (!tried.has(model) && !listing.candidates.some((candidate) => candidate.model === model)) {
          listing.candidates.push({ model, source: 'discovered_all' })
        }
      }
    }

    if (!listing.candidates.length) {
      attempts.push({
        provider: provider.name,
        model: null,
        source: 'discovery',
        reason: listing.discovery.ok ? 'no_models' : listing.discovery.error?.reason || 'discovery_failed',
        status: listing.discovery.error?.status || null,
        message: listing.discovery.error?.message || 'No chat-capable models were found for this key.',
      })
      recordChatFailure(attempts[attempts.length - 1])
      continue
    }

    for (let index = 0; index < listing.candidates.length; index += 1) {
      const candidate = listing.candidates[index]
      if (tried.has(candidate.model)) continue
      tried.add(candidate.model)

      try {
        const callStarted = Date.now()
        const text = await callProvider(provider, candidate.model, {
          messages,
          systemPrompt,
          mode,
          onDelta,
          fetchImpl,
        })
        if (!text || !text.trim()) {
          const empty = new Error('Provider returned an empty response')
          empty.status = 0
          throw empty
        }
        const latencyMs = Date.now() - callStarted
        recordChatSuccess(provider.name, candidate.model, latencyMs)
        log('chat_success', {
          request_id: requestId,
          provider: provider.name,
          model: candidate.model,
          source: candidate.source,
          latency_ms: latencyMs,
          attempts: attempts.length,
        })
        return {
          text,
          provider: provider.name,
          model: candidate.model,
          requestId,
          attempts,
          latencyMs: Date.now() - startedAt,
        }
      } catch (error) {
        const reason = classifyFailure(error)
        const record = {
          provider: provider.name,
          model: candidate.model,
          source: candidate.source,
          reason,
          status: Number(error?.status) || null,
          message: String(error?.message || '').slice(0, 240),
        }
        attempts.push(record)
        recordChatFailure(record)
        log('chat_failure', { request_id: requestId, ...record })

        if (reason === 'auth') break
        if (reason === 'model_not_found' && !refreshed) {
          refreshed = true
          discoveryCache.delete(provider.name)
          listing = await chatCandidates(provider, { fetchImpl, force: true })
          index = -1
          continue
        }
        if (reason === 'model_not_found' || reason === 'model_forbidden') {
          appendRemainingRanking()
          continue
        }
        if (reason === 'rate_limit' || reason === 'quota' || reason === 'billing_required' || reason === 'access_denied') break
        if (reason === 'timeout' || reason === 'network' || reason === 'provider_error') break
      }
    }
  }

  const diagnostics = {
    request_id: requestId,
    duration_ms: Date.now() - startedAt,
    configured_providers: providers.map((provider) => provider.name),
    attempts,
  }
  log('providers_exhausted', diagnostics)
  throw new AIUnavailableError(
    'AI_PROVIDERS_UNAVAILABLE',
    'Every configured AI provider failed. See diagnostics.attempts for provider-level reasons.',
    diagnostics
  )
}

// ===== Embeddings =====

function padToDimensions(vector, provider, model) {
  if (!Array.isArray(vector)) throw new Error(`${provider}/${model} returned no embedding vector`)
  if (vector.length === EMBEDDING_DIMENSIONS) return vector
  if (vector.length === 384) {
    return vector.concat(new Array(EMBEDDING_DIMENSIONS - vector.length).fill(0))
  }
  const error = new Error(
    `${provider}/${model} returned ${vector.length} embedding dimensions; expected ${EMBEDDING_DIMENSIONS}`
  )
  error.status = 0
  throw error
}

export function embeddingChain(env = process.env) {
  const chain = []
  if (env.GEMINI_API_KEY) {
    const models = [env.GEMINI_EMBEDDING_MODEL, 'text-embedding-004', 'gemini-embedding-001']
      .filter(Boolean)
      .map((model) => String(model).trim())
    for (const model of [...new Set(models)]) {
      chain.push({ provider: 'gemini', kind: 'gemini', model, apiKey: env.GEMINI_API_KEY })
    }
  }
  if (env.OPENAI_API_KEY) {
    chain.push({
      provider: 'openai',
      kind: 'openai',
      model: (env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small').trim(),
      apiKey: env.OPENAI_API_KEY,
    })
  }
  // A blank placeholder of a few characters is not a key.
  if (env.COHERE_API_KEY?.trim().length > 8) {
    chain.push({
      provider: 'cohere',
      kind: 'cohere',
      model: (env.COHERE_EMBEDDING_MODEL || 'embed-english-light-v3.0').trim(),
      apiKey: env.COHERE_API_KEY,
    })
  }
  return chain
}

async function callEmbedding(entry, text, { purpose, fetchImpl }) {
  if (entry.kind === 'gemini') {
    const body = {
      model: `models/${entry.model}`,
      content: { parts: [{ text }] },
      ...(entry.model.startsWith('gemini-embedding') ? { outputDimensionality: EMBEDDING_DIMENSIONS } : {}),
    }
    const response = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(entry.model)}:embedContent?key=${encodeURIComponent(entry.apiKey)}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      EMBEDDING_TIMEOUT_MS,
      fetchImpl
    )
    if (!response.ok) {
      throw new ProviderHTTPError({
        status: response.status,
        body: await readErrorBody(response),
        provider: entry.provider,
        model: entry.model,
      })
    }
    const data = await response.json()
    return data?.embedding?.values
  }

  if (entry.kind === 'openai') {
    const response = await fetchWithTimeout(
      'https://api.openai.com/v1/embeddings',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${entry.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: entry.model,
          input: text,
          dimensions: EMBEDDING_DIMENSIONS,
          encoding_format: 'float',
        }),
      },
      EMBEDDING_TIMEOUT_MS,
      fetchImpl
    )
    if (!response.ok) {
      throw new ProviderHTTPError({
        status: response.status,
        body: await readErrorBody(response),
        provider: entry.provider,
        model: entry.model,
      })
    }
    const data = await response.json()
    return data?.data?.[0]?.embedding
  }

  const response = await fetchWithTimeout(
    'https://api.cohere.com/v1/embed',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${entry.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        texts: [text],
        model: entry.model,
        input_type: purpose === 'query' ? 'search_query' : 'search_document',
        truncate: 'END',
      }),
    },
    EMBEDDING_TIMEOUT_MS,
    fetchImpl
  )
  if (!response.ok) {
    throw new ProviderHTTPError({
      status: response.status,
      body: await readErrorBody(response),
      provider: entry.provider,
      model: entry.model,
    })
  }
  const data = await response.json()
  return data?.embeddings?.[0]
}

export async function runEmbedding(text, { purpose = 'document', env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const chain = embeddingChain(env)
  const attempts = []

  if (!chain.length) {
    throw new AIUnavailableError(
      'EMBEDDINGS_NOT_CONFIGURED',
      'No embedding provider is configured. Set GEMINI_API_KEY, OPENAI_API_KEY or COHERE_API_KEY.',
      { attempts, configured_providers: [] }
    )
  }

  for (const entry of chain) {
    try {
      const vector = await callEmbedding(entry, text, { purpose, fetchImpl })
      const embedding = padToDimensions(vector, entry.provider, entry.model)
      recordEmbeddingSuccess(entry.provider, entry.model)
      log('embedding_success', {
        provider: entry.provider,
        model: entry.model,
        dimensions: embedding.length,
        purpose,
      })
      return { embedding, provider: entry.provider, model: entry.model, attempts }
    } catch (error) {
      const reason = classifyFailure(error)
      const record = {
        provider: entry.provider,
        model: entry.model,
        reason,
        status: Number(error?.status) || null,
        message: String(error?.message || '').slice(0, 240),
      }
      attempts.push(record)
      recordEmbeddingFailure(record)
      log('embedding_failure', record)
      if (reason === 'auth') {
        // Drop the remaining models for this provider; the key itself is rejected.
        const providerName = entry.provider
        for (let index = chain.length - 1; index >= 0; index -= 1) {
          if (chain[index].provider === providerName) chain.splice(index, 1)
        }
      }
    }
  }

  log('embeddings_exhausted', { attempts })
  throw new AIUnavailableError(
    'EMBEDDINGS_UNAVAILABLE',
    'Every configured embedding provider failed. See diagnostics.attempts for provider-level reasons.',
    { attempts, configured_providers: [...new Set(chain.map((entry) => entry.provider))] }
  )
}

// ===== Health =====

export async function getAIHealthReport({ env = process.env, fetchImpl = globalThis.fetch, probe = false } = {}) {
  const providers = buildProviders(env)
  const reports = []

  for (const provider of providers) {
    const discovery = await discoverProvider(provider, { fetchImpl, force: probe })
    const listing = await chatCandidates(provider, { fetchImpl })
    const state = providerState(provider.name)
    reports.push({
      name: provider.name,
      kind: provider.kind,
      configured: true,
      discovery: {
        ok: discovery.ok,
        checked_at: new Date(discovery.at).toISOString(),
        cache_ttl_ms: discovery.ttl,
        model_count: discovery.modelCount,
        chat_candidates: discovery.chatModels,
        embedding_models: discovery.embeddingModels.slice(0, 5),
        error: discovery.error,
      },
      chat_candidates: listing.candidates.map((candidate) => ({
        model: candidate.model,
        source: candidate.source,
      })),
      last_success_at: state.lastSuccessAt,
      last_error: state.lastError,
    })
  }

  const chatReady = reports.some((report) => report.chat_candidates.length > 0)
  const embeddingConfigured = embeddingChain(env).length > 0
  const embeddingHealthy = embeddingConfigured && (!health.embeddings.lastError || Boolean(health.embeddings.lastSuccessAt))
  const discoveryFailures = reports.filter((report) => !report.discovery.ok)
  const reasons = []

  let probeResult = null
  if (probe && chatReady) {
    try {
      const result = await runChat({
        messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
        systemPrompt: 'Reply with the single word OK.',
        mode: 'complete',
        env,
        fetchImpl,
      })
      probeResult = {
        ok: true,
        provider: result.provider,
        model: result.model,
        latency_ms: result.latencyMs,
        attempts: result.attempts,
      }
    } catch (error) {
      probeResult = {
        ok: false,
        code: error?.code || 'AI_PROBE_FAILED',
        message: String(error?.message || '').slice(0, 240),
        attempts: error?.diagnostics?.attempts || [],
      }
    }
  }

  let status = 'ok'
  if (!providers.length) {
    status = 'down'
    reasons.push('no_provider_keys')
  } else if (!chatReady) {
    status = 'down'
    reasons.push('no_chat_models_discovered')
  } else {
    if (discoveryFailures.length > 0) {
      status = 'degraded'
      reasons.push(`discovery_failed:${discoveryFailures.map((report) => report.name).join(',')}`)
    }
    if (health.chat.consecutiveFailures > 0) {
      status = 'degraded'
      reasons.push('last_chat_attempt_failed')
    }
    if (!embeddingConfigured) {
      status = 'degraded'
      reasons.push('no_embedding_provider')
    } else if (!embeddingHealthy) {
      status = 'degraded'
      reasons.push('embedding_attempt_failed')
    }
    if (probeResult && !probeResult.ok) {
      status = 'down'
      reasons.push('probe_failed')
    } else if (!probeResult && health.chat.successes === 0 && health.chat.failures === 0) {
      status = 'degraded'
      reasons.push('no_chat_observed')
    }
  }

  if (status === 'down') log('health_down', { providers: reports.map((r) => r.name), probe })
  else if (status === 'degraded') log('health_degraded', { providers: reports.map((r) => r.name) })

  return {
    status,
    checked_at: new Date().toISOString(),
    instance: health.instanceId,
    configured_providers: reports.map((report) => report.name),
    chat_ready: chatReady,
    embeddings_ready: embeddingHealthy,
    embeddings_configured: embeddingConfigured,
    status_reason: reasons,
    providers: reports,
    chat: { ...health.chat },
    embeddings: {
      ...health.embeddings,
      chain: embeddingChain(env).map((entry) => `${entry.provider}:${entry.model}`),
    },
    rag: { ...health.rag },
    ...(probeResult ? { probe: probeResult } : {}),
  }
}
