// The AI layer must discover usable models per key and fall back by failure
// reason, and it must fail with typed diagnostics instead of a generic message.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const registry = await import(pathToFileURL(path.join(process.cwd(), 'lib/ai/registry.js')).href)
const { aiEnvForRequest } = await import(pathToFileURL(path.join(process.cwd(), 'lib/ai/request-env.js')).href)

const {
  AIUnavailableError,
  buildProviders,
  classifyFailure,
  discoverProvider,
  getAIHealthReport,
  rankChatModels,
  resetAIState,
  runChat,
  runEmbedding,
} = registry

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

test('failures are classified by status and body', () => {
  assert.equal(classifyFailure({ status: 401 }), 'auth')
  assert.equal(classifyFailure({ status: 403 }), 'access_denied')
  assert.equal(classifyFailure({ status: 404 }), 'model_not_found')
  assert.equal(classifyFailure({ status: 402, body: 'Payment required to access this resource' }), 'billing_required')
  assert.equal(classifyFailure({ status: 403, body: 'AI Gateway requires a valid credit card on file' }), 'billing_required')
  assert.equal(classifyFailure({ status: 403, body: 'The model `qwen` is blocked at the organization level' }), 'model_forbidden')
  assert.equal(classifyFailure({ status: 400, body: 'The model requires terms acceptance' }), 'model_forbidden')
  assert.equal(classifyFailure({ status: 429, body: 'rate limit reached' }), 'rate_limit')
  assert.equal(classifyFailure({ status: 429, body: 'quota exceeded for this month' }), 'quota')
  assert.equal(classifyFailure({ status: 500 }), 'provider_error')
  assert.equal(classifyFailure({ name: 'TimeoutError' }), 'timeout')
  assert.equal(classifyFailure({ message: 'fetch failed' }), 'network')
  assert.equal(classifyFailure({ message: 'returned 512 embedding dimensions; expected 768' }), 'dimension_mismatch')
})

test('Vercel AI Gateway is configured from the deployment OIDC token', async () => {
  resetAIState()
  let authorization = null
  let model = null
  const fetchImpl = async (url, init = {}) => {
    const target = String(url)
    if (target.endsWith('/models')) {
      return jsonResponse({ data: [{ id: 'reflection/beam-free' }] })
    }
    authorization = init.headers?.Authorization
    model = JSON.parse(init.body).model
    return jsonResponse({ choices: [{ message: { content: 'OK' } }] })
  }

  const result = await runChat({
    messages: [{ role: 'user', content: 'hello' }],
    env: { VERCEL_OIDC_TOKEN: 'oidc-test-token' },
    fetchImpl,
  })

  assert.equal(result.provider, 'vercel-gateway')
  assert.equal(result.model, 'reflection/beam-free')
  assert.equal(authorization, 'Bearer oidc-test-token')
  assert.equal(model, 'reflection/beam-free')
})

test('the function request OIDC header reaches the provider environment', () => {
  const env = aiEnvForRequest({ headers: { get: (name) => name === 'x-vercel-oidc-token' ? 'request-oidc' : null } })
  assert.equal(env.VERCEL_OIDC_TOKEN, 'request-oidc')
})

test('model ranking prefers capable chat models and drops non-chat models', () => {
  const provider = { preferred: [/llama-3\.3-70b/i], maxCandidates: 3 }
  const ranked = rankChatModels(provider, [
    'whisper-large-v3',
    'llama-3.1-8b-instant',
    'llama-3.3-70b-versatile',
    'text-embedding-3-small',
  ])
  assert.deepEqual(ranked, ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'])
})

test('discovery lists only chat-capable models from the key', async () => {
  resetAIState()
  const provider = buildProviders({ GROQ_API_KEY: 'test-key' })[0]
  const fetchImpl = async (url) => {
    assert.match(String(url), /\/models$/)
    return jsonResponse({
      data: [
        { id: 'llama-3.3-70b-versatile' },
        { id: 'whisper-large-v3' },
        { id: 'nomic-embed-text-v1.5' },
      ],
    })
  }
  const discovery = await discoverProvider(provider, { fetchImpl, force: true })
  assert.equal(discovery.ok, true)
  assert.equal(discovery.modelCount, 3)
  assert.deepEqual(discovery.chatModels, ['llama-3.3-70b-versatile'])
  assert.deepEqual(discovery.embeddingModels, ['nomic-embed-text-v1.5'])
})

test('a rejected model triggers re-discovery and succeeds on a different model', async () => {
  resetAIState()
  let listCalls = 0
  const chatModels = []
  const fetchImpl = async (url, init = {}) => {
    const target = String(url)
    if (target.endsWith('/models')) {
      listCalls += 1
      const ids = listCalls === 1
        ? ['llama-3.1-8b-instant']
        : ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']
      return jsonResponse({ data: ids.map((id) => ({ id })) })
    }
    if (target.includes('/chat/completions')) {
      const body = JSON.parse(init.body)
      chatModels.push(body.model)
      if (body.model.includes('8b')) {
        return jsonResponse({ error: { message: 'The model does not exist' } }, 404)
      }
      return jsonResponse({ choices: [{ message: { content: 'OK' } }] })
    }
    throw new Error(`unexpected url ${target}`)
  }

  const result = await runChat({
    messages: [{ role: 'user', content: 'hello' }],
    env: { GROQ_API_KEY: 'test-key' },
    fetchImpl,
  })

  assert.equal(result.provider, 'groq')
  assert.equal(result.model, 'llama-3.3-70b-versatile')
  assert.equal(result.text, 'OK')
  assert.deepEqual(chatModels, ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile'])
  assert.equal(result.attempts[0].reason, 'model_not_found')
  assert.equal(listCalls, 2)
})

test('a model-level 403 tries the next discovered model', async () => {
  resetAIState()
  const chatModels = []
  const fetchImpl = async (url, init = {}) => {
    const target = String(url)
    if (target.endsWith('/models')) {
      return jsonResponse({ data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'llama-3.1-8b-instant' }] })
    }
    const body = JSON.parse(init.body)
    chatModels.push(body.model)
    if (body.model.includes('70b')) {
      return jsonResponse({ error: { message: 'The model `llama-3.3-70b-versatile` is blocked at the organization level' } }, 403)
    }
    return jsonResponse({ choices: [{ message: { content: 'OK' } }] })
  }

  const result = await runChat({
    messages: [{ role: 'user', content: 'hello' }],
    env: { GROQ_API_KEY: 'test-key' },
    fetchImpl,
  })

  assert.equal(result.model, 'llama-3.1-8b-instant')
  assert.deepEqual(chatModels, ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'])
  assert.equal(result.attempts[0].reason, 'model_forbidden')
})

test('an auth failure stops trying other models for that provider', async () => {
  resetAIState()
  let chatCalls = 0
  const fetchImpl = async (url) => {
    const target = String(url)
    if (target.endsWith('/models')) {
      return jsonResponse({ data: [{ id: 'llama-3.1-8b-instant' }, { id: 'llama-3.3-70b-versatile' }] })
    }
    chatCalls += 1
    return jsonResponse({ error: { message: 'invalid api key' } }, 401)
  }

  await assert.rejects(
    runChat({
      messages: [{ role: 'user', content: 'hello' }],
      env: { GROQ_API_KEY: 'bad-key' },
      fetchImpl,
    }),
    (error) => {
      assert.ok(error instanceof AIUnavailableError)
      assert.equal(error.code, 'AI_PROVIDERS_UNAVAILABLE')
      assert.equal(error.diagnostics.attempts[0].reason, 'auth')
      return true
    }
  )
  assert.equal(chatCalls, 1)
})

test('embeddings fall back from Gemini to OpenAI at 768 dimensions', async () => {
  resetAIState()
  const embeddingCalls = []
  const fetchImpl = async (url) => {
    const target = String(url)
    if (target.includes('generativelanguage.googleapis.com')) {
      embeddingCalls.push('gemini')
      return jsonResponse({ error: { message: 'The free tier is not available in your country' } }, 403)
    }
    if (target.includes('api.openai.com/v1/embeddings')) {
      embeddingCalls.push('openai')
      return jsonResponse({ data: [{ embedding: new Array(768).fill(0.25) }] })
    }
    throw new Error(`unexpected url ${target}`)
  }

  const result = await runEmbedding('renal physiology', {
    env: { GEMINI_API_KEY: 'g', OPENAI_API_KEY: 'o' },
    fetchImpl,
    purpose: 'query',
  })

  assert.equal(result.provider, 'openai')
  assert.equal(result.embedding.length, 768)
  assert.deepEqual(embeddingCalls, ['gemini', 'gemini', 'openai'])
  assert.equal(result.attempts[0].reason, 'access_denied')
})

test('total provider exhaustion throws typed diagnostics', async () => {
  resetAIState()
  const fetchImpl = async (url) => {
    const target = String(url)
    if (target.endsWith('/models')) {
      return jsonResponse({ data: [{ id: 'llama-3.1-8b-instant' }] })
    }
    return jsonResponse({ error: { message: 'model not found' } }, 404)
  }

  await assert.rejects(
    runChat({
      messages: [{ role: 'user', content: 'hello' }],
      env: { GROQ_API_KEY: 'test-key' },
      fetchImpl,
    }),
    (error) => {
      assert.ok(error instanceof AIUnavailableError)
      assert.equal(error.diagnostics.attempts.length >= 1, true)
      assert.ok(error.diagnostics.request_id.startsWith('ai-'))
      return true
    }
  )
})

test('health reports down when no provider keys are configured', async () => {
  resetAIState()
  const report = await getAIHealthReport({ env: {}, fetchImpl: async () => jsonResponse({}) })
  assert.equal(report.status, 'down')
  assert.equal(report.chat_ready, false)
  assert.equal(report.embeddings_ready, false)
  assert.deepEqual(report.configured_providers, [])
})
