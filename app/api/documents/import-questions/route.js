import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { uploadLimiter } from '@/lib/security/rate-limit'
import { getNextUsageResetAt, reserveAIUsage } from '@/lib/ai/usage-limits'
import { parseQuestionCsv } from '@/lib/study/csv-question-import.mjs'
import { validateString } from '@/lib/security/validation'

const MAX_CSV_BYTES = 2 * 1024 * 1024
const INSERT_BATCH_SIZE = 50
const CSV_MIME_TYPES = new Set(['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain', 'application/octet-stream'])

export async function POST(request) {
  const rateLimitResult = await uploadLimiter(request)
  if (rateLimitResult) return rateLimitResult

  let admin
  let userId
  let documentId
  let filePath
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })
    userId = user.id

    const form = await request.formData()
    const file = form.get('file')
    if (!file || typeof file.arrayBuffer !== 'function' || !file.name?.toLowerCase().endsWith('.csv')) {
      return Response.json({ error: 'Choose a .csv file to import.' }, { status: 400 })
    }
    if (file.size < 1 || file.size > MAX_CSV_BYTES) {
      return Response.json({ error: 'CSV files must be smaller than 2 MB.' }, { status: 400 })
    }
    const titleValidation = validateString(String(form.get('title') || file.name.replace(/\.csv$/i, '')).trim(), {
      minLength: 1, maxLength: 200, allowSpecialChars: true, name: 'Title',
    })
    const subjectInput = String(form.get('subject') || '').trim()
    const subjectValidation = subjectInput ? validateString(subjectInput, {
      maxLength: 200, allowSpecialChars: true, name: 'Subject',
    }) : { valid: true, sanitized: '' }
    if (!titleValidation.valid || !subjectValidation.valid) {
      return Response.json({ error: titleValidation.error || subjectValidation.error }, { status: 400 })
    }
    const title = titleValidation.sanitized
    const subject = subjectValidation.sanitized || null

    const fileMimeType = (file.type || '').split(';', 1)[0].trim().toLowerCase()
    if (fileMimeType && !CSV_MIME_TYPES.has(fileMimeType)) {
      return Response.json({ error: 'Choose a valid CSV text file.' }, { status: 400 })
    }
    const bytes = await file.arrayBuffer()
    if (bytes.byteLength > MAX_CSV_BYTES) return Response.json({ error: 'CSV files must be smaller than 2 MB.' }, { status: 400 })
    let text
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      return Response.json({ error: 'CSV must be valid UTF-8 text.' }, { status: 400 })
    }
    const parsed = parseQuestionCsv(text)
    if (parsed.errors.length) return Response.json({ error: 'CSV validation failed', details: parsed.errors }, { status: 422 })

    admin = createAdminClient()
    const { data: profile, error: profileError } = await admin.from('profiles').select('plan').eq('id', userId).single()
    if (profileError || !profile) return Response.json({ error: 'Could not check your account limits.' }, { status: 503 })
    const uploadReservation = await reserveAIUsage(admin, userId, profile.plan, 'upload')
    if (uploadReservation.unavailable) {
      return Response.json({ error: 'Upload limits are temporarily unavailable. Please try again shortly.' }, {
        status: 503, headers: { 'Cache-Control': 'private, no-store' },
      })
    }
    if (!uploadReservation.ok) {
      return Response.json({
        error: `Monthly upload limit reached (${uploadReservation.limit}). It resets on the first of next month.`,
        code: 'UPLOAD_LIMIT_REACHED',
        limit: uploadReservation.limit,
        reset_at: uploadReservation.resetAt || getNextUsageResetAt(),
      }, { status: 429, headers: { 'Cache-Control': 'private, no-store' } })
    }

    const timestamp = new Date().toISOString().slice(0, 10)
    filePath = `${userId}/${timestamp}/${crypto.randomUUID()}.csv`
    const { error: storageError } = await admin.storage.from('documents').upload(filePath, Buffer.from(bytes), {
      contentType: 'text/csv', upsert: false,
    })
    if (storageError) throw new Error('Could not store this CSV. Please try again.')

    const { data: document, error: documentError } = await admin.from('documents').insert({
      user_id: userId, title, subject, file_path: filePath, file_name: file.name.replace(/[^a-zA-Z0-9_\s.-]/g, '').slice(0, 255),
      file_size: file.size, content_type: 'text/csv', source_type: 'csv_import',
      status: 'processing',
    }).select('id').single()
    if (documentError || !document) throw new Error('Could not add this question set to your library.')
    documentId = document.id

    const records = parsed.questions.map(question => ({
      user_id: userId,
      document_id: documentId,
      subject,
      question_stem: question.question_stem,
      lead_in: question.lead_in,
      options: question.options,
      correct_option_id: question.correct_option_id,
      explanation_brief: question.explanation_brief,
      explanation_detailed: question.explanation_detailed,
      difficulty: 'medium',
      high_yield: true,
      exam: question.exam,
      year: question.year,
      topic: question.topic,
      source: question.source,
      import_type: 'csv',
    }))

    for (let offset = 0; offset < records.length; offset += INSERT_BATCH_SIZE) {
      const { error } = await admin.from('qbank_questions').insert(records.slice(offset, offset + INSERT_BATCH_SIZE))
      if (error) throw new Error('Could not save the imported questions. Please check that the latest study-library database migration is installed.')
    }

    const { error: readyError } = await admin.from('documents').update({
      status: 'ready', generated_assets: { lessons: 0, questions: records.length, flashcards: 0 }, status_message: null,
    }).eq('id', documentId).eq('user_id', userId)
    if (readyError) throw new Error('Questions were imported, but the library status could not be updated.')

    return Response.json({ document_id: documentId, status: 'ready', generated: { lessons: 0, questions: records.length, flashcards: 0 } }, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    if (admin && userId && documentId) {
      const { error: questionCleanupError } = await admin.from('qbank_questions')
        .delete().eq('user_id', userId).eq('document_id', documentId)
      if (questionCleanupError) console.error('[CSV import] Could not remove partial questions:', questionCleanupError.message)
      const { error: deleteError } = await admin.from('documents').delete().eq('id', documentId).eq('user_id', userId)
      if (deleteError) {
        console.error('[CSV import] Could not remove incomplete document:', deleteError.message)
        const { error: statusError } = await admin.from('documents')
          .update({ status: 'error', status_message: 'CSV import did not finish. Please retry the import.' })
          .eq('id', documentId).eq('user_id', userId)
        if (statusError) console.error('[CSV import] Could not mark document as failed:', statusError.message)
      } else if (filePath) {
        const { error: removeError } = await admin.storage.from('documents').remove([filePath])
        if (removeError) console.error('[CSV import] Could not clean stored source file:', removeError.message)
      }
    } else if (admin && filePath) {
      const { error: removeError } = await admin.storage.from('documents').remove([filePath])
      if (removeError) console.error('[CSV import] Could not clean stored source file:', removeError.message)
    }
    return Response.json({ error: error.message || 'CSV import failed. Please try again.' }, { status: 500 })
  }
}
