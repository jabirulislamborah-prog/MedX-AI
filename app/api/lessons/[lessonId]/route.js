import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { apiLimiter } from '@/lib/security/rate-limit'
import { validateUUID } from '@/lib/security/validation'

function publicOptions(options) {
  const parsed = Array.isArray(options) ? options : typeof options === 'string' ? JSON.parse(options) : []
  return parsed.map(({ id, text }) => ({ id, text }))
}

export async function GET(request, context) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const { lessonId } = await context.params
  if (!validateUUID(lessonId).valid) return Response.json({ error: 'Invalid lesson ID' }, { status: 400 })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const admin = createAdminClient()
  const { data: lesson, error: lessonError } = await admin.from('lessons')
    .select('id,title,description,subject,total_questions,xp_reward,is_completed,document_id,documents(source_type,title)')
    .eq('id', lessonId).eq('user_id', user.id).single()
  if (lessonError || !lesson) return Response.json({ error: 'Lesson not found' }, { status: 404 })

  const { data: questions, error: questionsError } = await admin.from('lesson_questions')
    .select('id,question_type,question_text,options,difficulty,question_order,explanation')
    .eq('lesson_id', lessonId).order('question_order')
  if (questionsError) return Response.json({ error: 'Could not load lesson questions' }, { status: 500 })

  try {
    return Response.json({
      lesson: {
        ...lesson,
        is_sample: lesson.documents?.source_type === 'sample',
      },
      questions: (questions || []).map(question => ({
        ...question,
        type: question.question_type,
        options: publicOptions(question.options),
      })),
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return Response.json({ error: 'Lesson questions are not in a valid format' }, { status: 500 })
  }
}

export async function POST(request, context) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const { lessonId } = await context.params
  if (!validateUUID(lessonId).valid) return Response.json({ error: 'Invalid lesson ID' }, { status: 400 })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  let body
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid answer request' }, { status: 400 })
  }
  if (!validateUUID(body?.question_id).valid || typeof body?.selected_answer !== 'string' || !body.selected_answer.trim() || body.selected_answer.length > 1000) {
    return Response.json({ error: 'Invalid answer request' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: question, error: questionError } = await admin.from('lesson_questions')
    .select('id,lesson_id,question_type,options,correct_answer,explanation')
    .eq('id', body.question_id).eq('lesson_id', lessonId).single()
  if (questionError || !question) return Response.json({ error: 'Question not found' }, { status: 404 })

  const { data: lesson, error: lessonError } = await admin.from('lessons')
    .select('id').eq('id', lessonId).eq('user_id', user.id).single()
  if (lessonError || !lesson) return Response.json({ error: 'Lesson not found' }, { status: 404 })

  if (question.question_type === 'mcq') {
    const options = Array.isArray(question.options) ? question.options : typeof question.options === 'string' ? JSON.parse(question.options) : []
    if (!options.some(option => option.id === body.selected_answer.trim())) {
      return Response.json({ error: 'Invalid answer option' }, { status: 400 })
    }
  }

  const { data: result, error: recordError } = await admin.rpc('record_lesson_answer', {
    uid: user.id,
    target_question_id: question.id,
    selected_answer: body.selected_answer.trim(),
  })
  if (recordError) {
    const status = recordError.message?.includes('already complete') ? 409 : 500
    return Response.json({ error: status === 409 ? 'This lesson is already complete' : 'Could not save your answer' }, { status })
  }

  const options = Array.isArray(question.options) ? question.options : typeof question.options === 'string' ? JSON.parse(question.options) : []
  const correctAnswer = question.question_type === 'mcq'
    ? options.find(option => option.is_correct === true || option.correct === true)?.id || question.correct_answer
    : question.correct_answer

  return Response.json({
    is_correct: result.is_correct,
    correct_answer: correctAnswer,
    correct_option_id: question.question_type === 'mcq' ? correctAnswer : null,
    selected_answer: result.selected_answer || body.selected_answer.trim(),
    explanation: question.explanation,
    xp_awarded: result.xp_awarded,
    lesson_completed: result.lesson_completed,
    already_recorded: result.already_recorded,
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
