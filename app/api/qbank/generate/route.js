import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { validateNumber, validateUUID } from '@/lib/security/validation'

export async function GET(request) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const url = new URL(request.url)
  const limitParam = url.searchParams.get('limit')
  const docId = url.searchParams.get('doc')

  // Bound result size so this stays predictable for large personal libraries.
  let limit = 20
  if (limitParam) {
    const limitValidation = validateNumber(limitParam, { min: 1, max: 100, name: 'Limit' })
    if (!limitValidation.valid) {
      return Response.json({ error: limitValidation.error }, { status: 400 })
    }
    limit = limitValidation.sanitized
  }

  // Validate docId if provided
  if (docId) {
    const docValidation = validateUUID(docId)
    if (!docValidation.valid) {
      return Response.json({ error: 'Invalid document ID' }, { status: 400 })
    }
  }

  let query = supabase.from('qbank_questions')
    .select('id,user_id,document_id,subject,system,question_stem,lead_in,options,difficulty,high_yield,explanation_brief,explanation_detailed,exam,year,topic,source,created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (docId) query = query.eq('document_id', docId)
  for (const filter of ['exam', 'year', 'topic', 'source']) {
    const value = url.searchParams.get(filter)
    if (value) {
      if (filter === 'year' && !/^\d{4}$/.test(value)) return Response.json({ error: 'Year must be four digits' }, { status: 400 })
      query = query.eq(filter, filter === 'year' ? Number(value) : value.slice(0, 120))
    }
  }

  const { data: qbankData, error } = await query
  if (error) return Response.json({ error: 'Could not load your question bank' }, { status: 500 })
  if (!qbankData) return Response.json({ questions: [] }, { headers: { 'Cache-Control': 'private, no-store' } })

  const shuffledQuestions = [...qbankData]
  for (let i = shuffledQuestions.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffledQuestions[i], shuffledQuestions[j]] = [shuffledQuestions[j], shuffledQuestions[i]]
  }
  const output = shuffledQuestions.map(question => {
    const options = Array.isArray(question.options)
      ? question.options
      : typeof question.options === 'string'
        ? JSON.parse(question.options)
        : []
    return {
      id: question.id,
      document_id: question.document_id,
      subject: question.subject,
      question_stem: question.question_stem,
      lead_in: question.lead_in,
      options: options.map(({ id, text }) => ({ id, text })),
      difficulty: question.difficulty,
      high_yield: question.high_yield,
      explanation_brief: question.explanation_brief,
      exam: question.exam,
      year: question.year,
      topic: question.topic,
      source: question.source,
    }
  })

  return Response.json({ questions: output }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })
  
  let body
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "That didn't go through. Refresh the page and try again." }, { status: 400 })
  }

  const { question_id, selected_option_id, time_taken_ms } = body || {}
  if (!validateUUID(question_id).valid || typeof selected_option_id !== 'string' || !selected_option_id.trim()) {
    return Response.json({ error: "That didn't go through. Refresh the page and try again." }, { status: 400 })
  }

  // Validate time_taken_ms if provided
  if (time_taken_ms !== undefined) {
    const timeValidation = validateNumber(time_taken_ms, { min: 0, max: 600000, name: 'Time' })
    if (!timeValidation.valid) {
      return Response.json({ error: timeValidation.error }, { status: 400 })
    }
  }
  
  const admin = createAdminClient()
  const { data: result, error: answerError } = await admin.rpc('record_qbank_answer', {
    uid: user.id,
    target_question_id: question_id,
    answer_option_id: selected_option_id.trim(),
    answer_time_taken_ms: time_taken_ms ?? 0,
  })

  if (answerError) {
    console.error('[QBank] Could not record answer:', answerError.message)
    if (answerError.message?.includes('Question not found')) return Response.json({ error: 'Question not found' }, { status: 404 })
    if (answerError.message?.includes('Invalid answer option')) return Response.json({ error: 'Invalid answer option' }, { status: 400 })
    return Response.json({ error: 'Could not save your answer' }, { status: 500 })
  }
  return Response.json({
    success: true,
    already_answered: result.already_answered,
    xp_awarded: result.already_answered ? 0 : result.xp_awarded,
    is_correct: result.is_correct,
    correct_option_id: result.correct_option_id,
    selected_option_id: result.selected_option_id,
    explanation_brief: result.explanation_brief,
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
