import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateEmbedding, generateStream, generateText } from '@/lib/ai/client'
import { recordRagFailure } from '@/lib/ai/registry'
import { SOCRATIC_SYSTEM, VOICE_SYSTEM, COACH_SYSTEM, SPRINT_SYSTEM, STUDENT_PROFILE_FRAGMENT } from '@/lib/ai/prompts'
import { weakSpotsPromptFragment } from '@/lib/study/weak-spots'
import { loadCoachSnapshot } from '@/lib/coach/snapshot'
import { QBANK_QUESTIONS } from '@/lib/data/qbank'
import { validateString, validateUUID, sanitizeInput, containsXSS } from '@/lib/security/validation'
import { chatLimiter } from '@/lib/security/rate-limit'
import { getAIUsagePolicy, reserveAIUsage } from '@/lib/ai/usage-limits'
import { aiEnvForRequest } from '@/lib/ai/request-env'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request) {
  // Apply rate limiting
  const rateLimitResult = await chatLimiter(request)
  if (rateLimitResult) return rateLimitResult
  const aiEnv = aiEnvForRequest(request)

  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

    const body = await request.json()
    let { message, conversation_id, document_id, mode, voice_session_id, card_id } = body
    const isVoice = mode === 'voice'
    // Coach and sprint modes get the learner's real history injected below.
    const isCoach = mode === 'coach' || mode === 'sprint'
    // Voice topics are resolved from the learner's own history below; nothing
    // the browser sends about its own weakness is trusted.
    let voiceTopics = []
    if (voice_session_id && !validateUUID(voice_session_id).valid) {
      return Response.json({ error: 'Invalid voice session ID' }, { status: 400 })
    }
    if (card_id && !validateUUID(card_id).valid) {
      return Response.json({ error: 'Invalid card ID' }, { status: 400 })
    }
    
    // Validate message input
    const messageValidation = validateString(message, {
      minLength: 1,
      maxLength: 5000,
      name: 'Message'
    })
    if (!messageValidation.valid) {
      return Response.json({ error: messageValidation.error }, { status: 400 })
    }
    
    // Additional XSS check
    if (containsXSS(message)) {
      return Response.json({ error: 'Message contains invalid content' }, { status: 400 })
    }
    
    // Sanitize message
    message = sanitizeInput(messageValidation.sanitized)
    
    // Validate conversation_id if provided
    if (conversation_id) {
      const convValidation = validateUUID(conversation_id)
      if (!convValidation.valid) {
        return Response.json({ error: 'Invalid conversation ID' }, { status: 400 })
      }
    }
    
    // Validate document_id if provided
    if (document_id) {
      const docValidation = validateUUID(document_id)
      if (!docValidation.valid) {
        return Response.json({ error: 'Invalid document ID' }, { status: 400 })
      }
    }

    // Voice sessions are optional bookkeeping — verify ownership when present
    // but never block the chat if the table/migration is unavailable.
    let voiceSession = null
    if (voice_session_id) {
      try {
        const adminCheck = createAdminClient()
        const { data } = await adminCheck.from('voice_sessions')
          .select('id,topics').eq('id', voice_session_id).eq('user_id', user.id).maybeSingle()
        voiceSession = data || null
        if (!voiceSession) {
          return Response.json({ error: 'Voice session not found' }, { status: 404 })
        }
      } catch (e) {
        console.error('[Chat] Voice session check failed:', e.message)
      }
    }

    const admin = createAdminClient()
    const { data: profile, error: profileError } = await admin.from('profiles').select('plan').eq('id', user.id).single()
    if (profileError || !profile) {
      return Response.json({ error: 'Could not check your AI usage limit. Please try again.' }, { status: 503 })
    }
    const userPlan = ['pro', 'annual', 'all_access'].includes(profile.plan) ? profile.plan : 'free'
    const usagePolicy = getAIUsagePolicy(userPlan)
    if (message.length > usagePolicy.maxTutorMessageChars) {
      return Response.json({
        error: `Tutor messages are limited to ${usagePolicy.maxTutorMessageChars.toLocaleString()} characters on your plan.`,
        code: 'TUTOR_MESSAGE_TOO_LONG',
        max_chars: usagePolicy.maxTutorMessageChars,
      }, { status: 413, headers: { 'Cache-Control': 'private, no-store' } })
    }

    // Resolve the selected private source through a user-scoped query before reserving usage.

    if (document_id) {
      const { data: document, error: documentError } = await admin.from('documents')
        .select('id').eq('id', document_id).eq('user_id', user.id).maybeSingle()
      if (documentError) return Response.json({ error: 'Could not verify the selected material.' }, { status: 500 })
      if (!document) return Response.json({ error: 'Document not found' }, { status: 404 })
    }

    let convId = conversation_id
    if (convId) {
      const { data: conversation, error: conversationError } = await admin.from('chat_conversations')
        .select('id,context_document_id').eq('id', convId).eq('user_id', user.id).maybeSingle()
      if (conversationError) return Response.json({ error: 'Could not verify this conversation.' }, { status: 500 })
      if (!conversation) return Response.json({ error: 'Conversation not found' }, { status: 404 })
      if (document_id && conversation.context_document_id !== document_id) {
        return Response.json({ error: 'This conversation is linked to different study material. Start a new chat.' }, { status: 409 })
      }
      document_id = conversation.context_document_id
    }

    if (!convId) {
      const { data: conv, error: conversationError } = await admin.from('chat_conversations').insert({
        user_id: user.id, context_document_id: document_id || null
      }).select('id').single()
      if (conversationError || !conv) {
        console.error('[Chat] Could not create conversation:', conversationError?.message)
        return Response.json({ error: 'Could not start a conversation' }, { status: 500 })
      }
      convId = conv.id
    }

    console.log('[Chat] Processing message from user:', user.id)

    const { data: hist, error: historyError } = await admin.from('chat_messages')
      .select('role,content').eq('conversation_id', convId)
      .order('created_at').limit(10)
    if (historyError) {
      console.error('[Chat] Could not load history:', historyError.message)
      return Response.json({ error: 'Could not load conversation' }, { status: 500 })
    }
    const history = hist || []

    const usageReservation = await reserveAIUsage(admin, user.id, userPlan, 'tutor_message')
    if (usageReservation.unavailable) {
      return Response.json({ error: 'AI usage limits are temporarily unavailable. Please try again shortly.' }, { status: 503 })
    }
    if (!usageReservation.ok) {
      return Response.json({
        error: `Monthly tutor message limit reached (${usageReservation.limit}). It resets on the first of next month.`,
        code: 'TUTOR_MESSAGE_LIMIT_REACHED',
        limit: usageReservation.limit,
        reset_at: usageReservation.resetAt,
      }, { status: 429, headers: { 'Cache-Control': 'private, no-store' } })
    }

    // RAG is scoped to the selected private document when provided, otherwise it searches the user's own library.
    let context = '\n\nUse your medical knowledge to answer this question. Provide educational, Socratic guidance.'
    let ragError = null
    try {
      console.log('[Chat] Generating embedding for RAG...')
      const queryEmbedding = await generateEmbedding(message, { purpose: 'query', env: aiEnv })
      if (queryEmbedding && queryEmbedding.length > 0) {
        console.log('[Chat] Embedding generated, searching chunks...')
        const { data: chunks } = await admin.rpc('match_chunks', {
          query_embedding: `[${queryEmbedding.join(',')}]`,
          match_threshold: 0.5, match_count: 4,
          filter_user_id: user.id,
          ...(document_id ? { filter_document_id: document_id } : {}),
        })
        if (chunks?.length) {
          context = '\n\nRELEVANT STUDY MATERIAL:\n' + chunks.map(c => c.content).join('\n---\n')
          console.log('[Chat] Found', chunks.length, 'relevant chunks')
        }
      }
    } catch (e) {
      ragError = {
        code: e.code || 'RAG_FAILED',
        request_id: e.diagnostics?.request_id || null,
        message: e.message?.substring(0, 160),
      }
      recordRagFailure(e)
      console.error('[Chat] RAG degraded:', JSON.stringify(ragError))
    }

    // Save user message
    if (convId) {
      try {
        const { error } = await admin.from('chat_messages').insert({ conversation_id: convId, role: 'user', content: message })
        if (error) throw error
      } catch (e) {
        console.error('[Chat] Could not save user message:', e.message)
        return Response.json({ error: 'Could not save your message' }, { status: 500 })
      }
    }

    // Coach modes read the learner's own scored history on the server; the
    // profile is never trusted from the browser.
    let profileContext = ''
    if (isCoach) {
      try {
        const snapshot = await loadCoachSnapshot(admin, user.id, { qbankQuestions: QBANK_QUESTIONS })
        profileContext = STUDENT_PROFILE_FRAGMENT(snapshot)
      } catch (e) {
        console.error('[Chat] Could not load the coach profile:', e.message?.substring(0, 120))
      }
    }

    // Voice mode: the weak areas always come from the learner's own scored
    // history. A session's stored topics are only a fallback for when the
    // snapshot cannot be read, so an empty client payload can never leave
    // Drilly with no weak spot to work on.
    let cardContext = ''
    if (isVoice) {
      try {
        const snapshot = await loadCoachSnapshot(admin, user.id)
        voiceTopics = snapshot?.weak || []
      } catch (e) {
        console.error('[Chat] Could not load weak spots:', e.message?.substring(0, 120))
      }
      if (!voiceTopics.length && Array.isArray(voiceSession?.topics)) {
        voiceTopics = voiceSession.topics
      }

      if (card_id) {
        const { data: card } = await admin.from('flashcards')
          .select('id,front_text,back_text')
          .eq('id', card_id).eq('user_id', user.id).maybeSingle()
        if (card) {
          cardContext = `\n\nCURRENT FLASHCARD the student is revising: front: ${String(card.front_text).slice(0, 600)}\nanswer: ${String(card.back_text || '').slice(0, 900)}\nAsk them to recall it out loud. Confirm briefly, then say the answer in one short sentence.`
        }
      }
    }

    // Build prompt
    const historyText = (history || []).map(m => `${m.role}: ${m.content}`).join('\n')
    const voiceContext = isVoice
      ? `${weakSpotsPromptFragment({ weak: voiceTopics })}${cardContext}`
      : ''
    const fullPrompt = `${historyText}\nuser: ${message}${context}${voiceContext}${profileContext}`
    const systemPrompt = isVoice ? VOICE_SYSTEM
      : mode === 'sprint' ? SPRINT_SYSTEM
        : mode === 'coach' ? COACH_SYSTEM
          : SOCRATIC_SYSTEM
    console.log('[Chat] Full prompt length:', fullPrompt.length)

    // ===== Try streaming first, fall back to non-streaming =====
    const encoder = new TextEncoder()
    let fullResponse = ''
    let aiFailed = false

    console.log('[Chat] Starting AI stream...')

    const stream = new ReadableStream({
      async start(controller) {
        try {
          let chunkCount = 0
          for await (const chunk of generateStream(fullPrompt, systemPrompt, { env: aiEnv })) {
            fullResponse += chunk
            chunkCount++
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: chunk, conversation_id: convId })}\n\n`))
          }
          console.log('[Chat] Stream complete,', chunkCount, 'chunks,', fullResponse.length, 'chars')
        } catch (streamError) {
          const diagnostics = streamError?.diagnostics || {}
          console.error('[Chat] Stream failed:', JSON.stringify({
            code: streamError?.code || 'AI_STREAM_FAILED',
            message: streamError?.message?.substring(0, 200),
            request_id: diagnostics.request_id || null,
            attempts: diagnostics.attempts || [],
          }))

          // FALLBACK: one non-streaming attempt, without the JSON instruction.
          if (!fullResponse) {
            try {
              console.log('[Chat] Attempting non-streaming fallback...')
              const fallbackText = await generateText(
                `${fullPrompt}\n\nRespond as a medical tutor in plain text. Be helpful and educational.`,
                systemPrompt,
                { env: aiEnv },
              )
              fullResponse = fallbackText
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: fallbackText, conversation_id: convId })}\n\n`))
              console.log('[Chat] Non-streaming fallback succeeded')
            } catch (fallbackError) {
              const fallbackDiagnostics = fallbackError?.diagnostics || diagnostics
              const requestId = fallbackDiagnostics.request_id || 'ai-unknown'
              const reasons = [...new Set((fallbackDiagnostics.attempts || []).map((attempt) =>
                `${attempt.provider}${attempt.model ? `/${attempt.model}` : ''}:${attempt.reason}`
              ))].slice(0, 5).join(', ')
              const summary = reasons || fallbackError?.message || 'no provider accepted the request'
              console.error('[Chat] AI unavailable:', JSON.stringify({
                request_id: requestId,
                attempts: fallbackDiagnostics.attempts || [],
                rag: ragError,
              }))
              aiFailed = true
              const errorMsg = `AI services are unavailable right now (ref ${requestId}). ${summary}. Your message was saved — check /api/health/ai for live status and try again shortly.`
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({
                text: errorMsg,
                conversation_id: convId,
                error: {
                  code: fallbackError?.code || 'AI_PROVIDERS_UNAVAILABLE',
                  request_id: requestId,
                  reasons: summary,
                },
              })}\n\n`))
            }
          }
        }

        // Save assistant message
        if (convId && fullResponse && !aiFailed) {
          try {
            const { error } = await admin.from('chat_messages').insert({ conversation_id: convId, role: 'assistant', content: fullResponse })
            if (error) throw error
          } catch (e) {
            console.error('[Chat] Could not save assistant message:', e.message)
          }
        }
        // Count voice turns against the session (best-effort, never blocks).
        if (voiceSession) {
          try {
            const { data: current } = await admin.from('voice_sessions')
              .select('turn_count').eq('id', voiceSession.id).maybeSingle()
            if (current && Number.isInteger(current.turn_count)) {
              await admin.from('voice_sessions')
                .update({ turn_count: current.turn_count + 1 }).eq('id', voiceSession.id)
            }
          } catch {}
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      }
    })

    return new Response(stream, {
      headers: {
        'X-Tutor-Message-Limit': String(usagePolicy.maxTutorMessageChars),
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Connection': 'keep-alive',
        'X-Conversation-Id': convId || '',
      },
    })
  } catch (error) {
    console.error('[Chat] Top-level error:', error.message, error.stack?.substring(0, 300))
    return Response.json({ error: error.message }, { status: 500 })
  }
}
