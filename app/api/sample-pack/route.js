import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { apiLimiter } from '@/lib/security/rate-limit'
import { SAMPLE_PACK, SAMPLE_PACK_COUNTS } from '@/lib/samples/lesson-pack'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'private, no-store' }

function lessonSummary(lesson) {
  return {
    id: lesson.id,
    title: lesson.title,
    is_completed: lesson.is_completed === true,
    total_questions: lesson.total_questions,
  }
}

// Copy the authored sample pack into the learner's own library. This is a
// normal private document, so every existing study screen keeps working; it
// consumes no upload or AI quota because no processing model is called.
export async function POST(request) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const admin = createAdminClient()

  const { data: existingDocument, error: existingDocumentError } = await admin
    .from('documents')
    .select('id,title,status,generated_assets')
    .eq('user_id', user.id)
    .eq('source_type', 'sample')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (existingDocumentError) {
    console.error('[Sample pack] Could not look up an existing pack:', existingDocumentError.message)
    return Response.json({ error: 'Could not start the sample lesson. Please try again.' }, { status: 500 })
  }

  if (existingDocument) {
    const { data: existingLesson, error: existingLessonError } = await admin
      .from('lessons')
      .select('id,title,is_completed,total_questions')
      .eq('document_id', existingDocument.id)
      .eq('user_id', user.id)
      .order('lesson_order', { ascending: true })
      .limit(1)
      .maybeSingle()

    if (existingLessonError) {
      console.error('[Sample pack] Could not look up the sample lesson:', existingLessonError.message)
      return Response.json({ error: 'Could not open the sample lesson. Please try again.' }, { status: 500 })
    }

    if (existingLesson) {
      return Response.json({
        already_exists: true,
        document_id: existingDocument.id,
        lesson_id: existingLesson.id,
        lesson: lessonSummary(existingLesson),
        generated: existingDocument.generated_assets || SAMPLE_PACK_COUNTS,
        rights: SAMPLE_PACK.meta.rights,
      }, { headers: NO_STORE })
    }
  }

  let documentId = existingDocument?.id || null
  let createdDocument = false

  if (documentId) {
    const { error: refreshError } = await admin.from('documents').update({
      title: SAMPLE_PACK.meta.documentTitle,
      subject: SAMPLE_PACK.meta.subject,
      file_name: 'Original MedDrill sample pack',
      content_type: 'text/plain',
      status: 'ready',
      status_message: null,
      total_chunks: 0,
      generated_assets: SAMPLE_PACK_COUNTS,
    }).eq('id', documentId).eq('user_id', user.id)

    if (refreshError) {
      console.error('[Sample pack] Could not refresh the sample document:', refreshError.message)
      return Response.json({ error: 'Could not start the sample lesson. Please try again.' }, { status: 500 })
    }
  } else {
    const { data: document, error: documentError } = await admin.from('documents').insert({
      user_id: user.id,
      title: SAMPLE_PACK.meta.documentTitle,
      subject: SAMPLE_PACK.meta.subject,
      file_name: 'Original MedDrill sample pack',
      content_type: 'text/plain',
      source_type: 'sample',
      file_size: null,
      status: 'ready',
      total_chunks: 0,
      generated_assets: SAMPLE_PACK_COUNTS,
    }).select('id').single()

    if (documentError || !document) {
      console.error('[Sample pack] Could not create the sample document:', documentError?.message)
      return Response.json({ error: 'Could not start the sample lesson. Please try again.' }, { status: 500 })
    }

    documentId = document.id
    createdDocument = true
  }

  async function discardNewDocument() {
    if (!createdDocument) return
    const { error } = await admin.from('documents').delete().eq('id', documentId).eq('user_id', user.id)
    if (error) console.error('[Sample pack] Could not clean up a partial sample pack:', error.message)
  }

  const { data: lesson, error: lessonError } = await admin.from('lessons').insert({
    user_id: user.id,
    document_id: documentId,
    title: SAMPLE_PACK.lesson.title,
    description: SAMPLE_PACK.lesson.description,
    subject: SAMPLE_PACK.meta.subject,
    lesson_order: 0,
    total_questions: SAMPLE_PACK.lesson.questions.length,
    xp_reward: SAMPLE_PACK.lesson.xpReward,
  }).select('id,title,is_completed,total_questions').single()

  if (lessonError || !lesson) {
    console.error('[Sample pack] Could not create the sample lesson:', lessonError?.message)
    await discardNewDocument()
    return Response.json({ error: 'Could not start the sample lesson. Please try again.' }, { status: 500 })
  }

  const lessonQuestions = SAMPLE_PACK.lesson.questions.map((question, index) => ({
    lesson_id: lesson.id,
    question_type: question.type,
    question_text: question.question,
    options: question.options || null,
    correct_answer: question.correctAnswer,
    explanation: question.explanation,
    difficulty: index < 3 ? 1 : index < 6 ? 2 : 3,
    question_order: index,
  }))

  const questionInsert = await admin.from('lesson_questions').insert(lessonQuestions)
  if (questionInsert.error) {
    console.error('[Sample pack] Could not create the sample lesson questions:', questionInsert.error.message)
    await discardNewDocument()
    return Response.json({ error: 'Could not start the sample lesson. Please try again.' }, { status: 500 })
  }

  const now = new Date().toISOString()
  const flashcards = SAMPLE_PACK.flashcards.map((card) => ({
    user_id: user.id,
    document_id: documentId,
    front_text: card.front,
    back_text: card.back,
    card_type: 'basic',
    next_review_at: now,
  }))

  const flashcardInsert = await admin.from('flashcards').insert(flashcards)
  if (flashcardInsert.error) {
    console.error('[Sample pack] Could not create the sample flashcards:', flashcardInsert.error.message)
    await discardNewDocument()
    return Response.json({ error: 'Could not start the sample lesson. Please try again.' }, { status: 500 })
  }

  const questions = SAMPLE_PACK.qbank.map((question) => ({
    user_id: user.id,
    document_id: documentId,
    subject: SAMPLE_PACK.meta.subject,
    question_stem: question.stem,
    lead_in: question.leadIn,
    options: question.options.map((option) => ({
      ...option,
      is_correct: option.id === question.correct,
    })),
    correct_option_id: question.correct,
    explanation_brief: question.explanation,
    explanation_detailed: question.explanation,
    difficulty: question.difficulty || 'medium',
    high_yield: question.highYield === true,
    exam: 'USMLE Step 1',
    topic: question.topic,
    source: 'MedDrill sample pack',
    import_type: 'generated',
  }))

  const qbankInsert = await admin.from('qbank_questions').insert(questions)
  if (qbankInsert.error) {
    console.error('[Sample pack] Could not create the sample QBank questions:', qbankInsert.error.message)
    await discardNewDocument()
    return Response.json({ error: 'Could not start the sample lesson. Please try again.' }, { status: 500 })
  }

  return Response.json({
    already_exists: false,
    document_id: documentId,
    lesson_id: lesson.id,
    lesson: lessonSummary(lesson),
    generated: SAMPLE_PACK_COUNTS,
    rights: SAMPLE_PACK.meta.rights,
  }, { headers: NO_STORE })
}
