import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { generateJSON, generateEmbedding } from '@/lib/ai/client'
import { LESSON_PROMPT, FLASHCARD_PROMPT, QBANK_PROMPT } from '@/lib/ai/prompts'
import { validateFileUpload, validateString, sanitizeInput } from '@/lib/security/validation'
import { uploadLimiter } from '@/lib/security/rate-limit'
import { getAIUsagePolicy, reserveAIUsage } from '@/lib/ai/usage-limits'
import { aiEnvForRequest } from '@/lib/ai/request-env'

export const maxDuration = 300

function withTimeout(promise, ms, errorMsg) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(errorMsg)), ms))
  ])
}

// Apply rate limiting
export async function POST(request) {
  const rateLimitResult = await uploadLimiter(request)
  if (rateLimitResult) return rateLimitResult
  const aiEnv = aiEnvForRequest(request)

  let activeAdmin = null
  let activeUserId = null
  let activeDocumentId = null
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

    const formData = await request.formData()
    const file = formData.get('file')
    const subjectInput = formData.get('subject') || 'Medical Content'

    // Validate file upload
    const fileValidation = validateFileUpload(file)
    if (!fileValidation.valid) {
      return Response.json({ error: fileValidation.error }, { status: 400 })
    }
    if (file.name.toLowerCase().endsWith('.csv')) {
      return Response.json({ error: 'Import CSV question sets with the CSV question importer.' }, { status: 400 })
    }

    // Validate and sanitize subject
    const subjectValidation = validateString(subjectInput, {
      maxLength: 200,
      allowSpecialChars: false,
      name: 'Subject'
    })
    if (!subjectValidation.valid) {
      return Response.json({ error: subjectValidation.error }, { status: 400 })
    }
    
    const subject = sanitizeInput(subjectValidation.sanitized)

    if (!file) return Response.json({ error: 'No file provided' }, { status: 400 })

    const admin = createAdminClient()
    activeAdmin = admin
    activeUserId = user.id

    const { data: profile, error: profileError } = await admin.from('profiles').select('plan').eq('id', user.id).single()
    if (profileError || !profile) return Response.json({ error: 'Could not check your account limits. Please try again.' }, { status: 503 })
    const userPlan = ['pro', 'annual', 'all_access'].includes(profile?.plan) ? profile.plan : 'free'

    const usagePolicy = getAIUsagePolicy(userPlan)
    if (file.size > usagePolicy.maxFileBytes) {
      return Response.json({
        error: `Files must be ${Math.round(usagePolicy.maxFileBytes / (1024 * 1024))} MB or smaller on your plan.`,
      }, { status: 413, headers: { 'Cache-Control': 'private, no-store' } })
    }

    // Secure filename - use sanitized name with timestamp
    const timestamp = Date.now()
    const sanitizedName = fileValidation.sanitizedName
    const fileName = `${user.id}/${timestamp}_${crypto.randomUUID()}_${sanitizedName}`
    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const extension = sanitizedName.split('.').pop()?.toLowerCase()
    const mimeType = fileValidation.mimeType

    const { error: storageError } = await admin.storage.from('documents').upload(fileName, buffer, { contentType: mimeType })
    if (storageError) throw new Error('Could not store this document. Please try again.')

    // Validate the title before reserving usage or creating a document.
    const titleInput = formData.get('title') || file.name.replace(/\.[^.]+$/, '')
    const titleValidation = validateString(titleInput, { maxLength: 200, allowSpecialChars: true, name: 'Title' })
    if (!titleValidation.valid || !titleValidation.sanitized.trim()) {
      await admin.storage.from('documents').remove([fileName])
      return Response.json({ error: titleValidation.error || 'Document title is required.' }, { status: 400 })
    }
    const usageReservation = await reserveAIUsage(admin, user.id, userPlan, 'ai_document')
    if (usageReservation.unavailable) {
      const { error: removeError } = await admin.storage.from('documents').remove([fileName])
      if (removeError) console.error('[Process] Could not remove upload after quota check failed:', removeError.message)
      return Response.json({ error: 'AI usage limits are temporarily unavailable. Please try again shortly.' }, {
        status: 503, headers: { 'Cache-Control': 'private, no-store' },
      })
    }
    if (!usageReservation.ok) {
      const { error: removeError } = await admin.storage.from('documents').remove([fileName])
      if (removeError) console.error('[Process] Could not remove upload that exceeded quota:', removeError.message)
      const tooManyUploads = usageReservation.usageType === 'upload'
      return Response.json({
        error: tooManyUploads
          ? `Monthly upload limit reached (${usageReservation.limit}). It resets on the first of next month.`
          : `Monthly AI document limit reached (${usageReservation.limit}). It resets on the first of next month.`,
        code: tooManyUploads ? 'UPLOAD_LIMIT_REACHED' : 'AI_DOCUMENT_LIMIT_REACHED',
        limit: usageReservation.limit,
        reset_at: usageReservation.resetAt,
      }, { status: 429, headers: { 'Cache-Control': 'private, no-store' } })
    }

    const { data: doc, error: documentError } = await admin.from('documents').insert({
      user_id: user.id, title: sanitizeInput(titleValidation.sanitized), file_path: fileName,
      file_name: sanitizedName, content_type: mimeType, source_type: 'upload',
      file_size: file.size, status: 'processing', subject
    }).select().single()
    if (documentError || !doc) {
      await admin.storage.from('documents').remove([fileName])
      throw new Error('Could not save this document. Please try again.')
    }

    activeDocumentId = doc.id

    // Parse text from file using the installed parsers for supported formats
    let extractedText = ''
    console.log('[Process] Starting file parsing, mimeType:', mimeType)

    const isPdf = mimeType === 'application/pdf'
    const isTextFile = mimeType === 'text/plain' || mimeType === 'text/csv'
    const isDocx = mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' && extension === 'docx'
    const isPptx = mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' && extension === 'pptx'
    const isXlsx = mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' && extension === 'xlsx'

    if (isPdf) {
      try {
        console.log('[Process] Parsing PDF...')
        const { PDFParse } = await import('pdf-parse')
        const parser = new PDFParse({ data: new Uint8Array(buffer) })
        try {
          const pdfData = await withTimeout(parser.getText(), 45000, 'PDF parsing timed out after 45s')
          extractedText = pdfData.text || ''
        } finally {
          await parser.destroy()
        }
        console.log('[Process] PDF parsed, text length:', extractedText.length)
      } catch (e) {
        throw new Error('This PDF could not be parsed. It may be scanned or damaged; try a searchable PDF or a CSV export.')
      }
    } else if (isDocx) {
      try {
        console.log('[Process] Parsing DOCX...')
        const mammoth = await import('mammoth')
        const result = await withTimeout(mammoth.default.extractRawText({ buffer }), 30000, 'DOCX parsing timed out')
        extractedText = result.value || ''
        console.log('[Process] DOCX parsed, text length:', extractedText.length)
      } catch (e) {
        console.error('[Process] DOCX parse error:', e)
        try {
            const officeparser = await import('officeparser')
          const parse = officeparser.parseOffice || officeparser.default?.parseOffice
          if (!parse) throw new Error('Office parser is unavailable.')
          const ast = await withTimeout(parse(buffer), 30000, 'DOCX fallback timed out')
          extractedText = typeof ast === 'string' ? ast : ast?.toText?.() || ''
          console.log('[Process] DOCX fallback (officeparser), text length:', extractedText.length)
        } catch (e2) {
          console.error('[Process] DOCX fallback also failed:', e2)
          throw new Error('This Word document could not be parsed. Try saving it as DOCX or TXT and upload again.')
        }
      }
    } else if (isPptx && extension === 'pptx') {
      try {
        console.log('[Process] Parsing PPTX with officeparser...')
        const officeparser = await import('officeparser')
        const parse = officeparser.parseOffice || officeparser.default?.parseOffice
        if (!parse) throw new Error('Office parser is unavailable.')
        const ast = await withTimeout(parse(buffer), 30000, 'PPTX parsing timed out')
        extractedText = typeof ast === 'string' ? ast : ast?.toText?.() || ''
        console.log('[Process] PPTX parsed, text length:', extractedText.length)
      } catch (e) {
        throw new Error('This PowerPoint file could not be parsed. Try saving it as PPTX or PDF and upload again.')
      }
    } else if (isXlsx) {
      try {
        console.log('[Process] Parsing XLSX...')
        const XLSX = await import('xlsx')
        const workbook = XLSX.default.read(buffer, { type: 'buffer' })
        let sheetText = ''
        for (const sheetName of workbook.SheetNames) {
          const sheet = workbook.Sheets[sheetName]
          sheetText += `\n=== ${sheetName} ===\n${XLSX.default.utils.sheet_to_csv(sheet)}`
        }
        extractedText = sheetText
        console.log('[Process] XLSX parsed, text length:', extractedText.length)
      } catch (e) {
        throw new Error('This spreadsheet could not be parsed. Try saving it as XLSX or CSV and upload again.')
      }
    } else if (isTextFile) {
      extractedText = buffer.toString('utf-8')
      console.log('[Process] Text file parsed, text length:', extractedText.length)
    } else {
      throw new Error('This file type is not supported by the verified parsers. Upload PDF, DOCX, PPTX, XLSX, TXT, or CSV.')
    }

    if (typeof extractedText !== 'string') extractedText = String(extractedText || '')
    if (!extractedText || extractedText.trim().length < 100) {
      throw new Error('We could not extract enough readable text. Scanned PDFs need OCR; try a searchable PDF, DOCX, PPTX, XLSX or TXT file.')
    }
    if (extractedText.length > usagePolicy.maxExtractedChars) {
      await Promise.all([
        admin.storage.from('documents').remove([fileName]),
        admin.from('documents').delete().eq('id', doc.id).eq('user_id', user.id),
      ])
      activeDocumentId = null
      return Response.json({
        error: `Processing is limited to ${usagePolicy.maxExtractedChars.toLocaleString()} extracted characters on your plan.`,
        code: 'DOCUMENT_TOO_LARGE',
        max_extracted_chars: usagePolicy.maxExtractedChars,
      }, { status: 413, headers: { 'Cache-Control': 'private, no-store' } })
    }

    // Clean up any problematic characters that could confuse the AI
    extractedText = extractedText
      .replace(/\x00/g, '') // Remove null bytes
      .replace(/[\x01-\x08]/g, '') // Remove control characters
      .replace(/={3,}/g, '=') // Normalize multiple equals
      .replace(/-{3,}/g, '-') // Normalize multiple dashes
      .replace(/\n{4,}/g, '\n\n\n') // Limit excessive newlines
      .trim()

    console.log('[Process] Cleaned text length:', extractedText.length)

    // Split the entire extracted document into overlapping, bounded segments.
    const chunkSize = 3000
    const overlap = 300
    const chunks = []
    for (let i = 0; i < extractedText.length; i += chunkSize - overlap) {
      chunks.push(extractedText.slice(i, i + chunkSize))
    }
    console.log('[Process] Created', chunks.length, 'document chunks')

    // Embed every chunk in bounded concurrency and bounded database insert batches.
    const insertBatchSize = 50
    const embeddingConcurrency = 4
    for (let offset = 0; offset < chunks.length; offset += embeddingConcurrency * insertBatchSize) {
      const slice = chunks.slice(offset, offset + embeddingConcurrency * insertBatchSize)
      for (let batchOffset = 0; batchOffset < slice.length; batchOffset += embeddingConcurrency) {
        const group = slice.slice(batchOffset, batchOffset + embeddingConcurrency)
        const embeddings = await Promise.all(group.map(async (content, itemIndex) => {
          try {
            const embedding = await generateEmbedding(content, { env: aiEnv })
            return {
              document_id: doc.id, user_id: user.id, content,
              chunk_index: offset + batchOffset + itemIndex,
              embedding: `[${embedding.join(',')}]`,
              metadata: { subject, chunkIndex: offset + batchOffset + itemIndex },
            }
          } catch (error) {
            console.error('[Process] Embedding failed for chunk', offset + batchOffset + itemIndex, JSON.stringify({
              code: error.code || 'EMBEDDING_FAILED',
              request_id: error.diagnostics?.request_id || null,
              attempts: error.diagnostics?.attempts || [],
            }))
            throw new Error('Could not index every section of this document. Please retry processing.')
          }
        }))
        const records = embeddings.filter(Boolean)
        if (records.length) {
          const { error } = await admin.from('document_chunks').insert(records)
          if (error) throw new Error('Could not save all searchable document sections. Please retry processing.')
        }
      }
    }

    let lessonsGenerated = 0
    let flashcardsGenerated = 0
    let questionsGenerated = 0
    let generationBatch = 0

    // Generate study assets for every document section. Three model calls run in parallel per bounded batch.
    for (let offset = 0; offset < chunks.length; offset += 5) {
      const contentForGeneration = chunks.slice(offset, offset + 5).join('\n\n')
      const [lessonData, fcData, qbData] = await Promise.all([
        generateJSON(LESSON_PROMPT(contentForGeneration, subject), '', { env: aiEnv }).catch(e => {
          console.error('Lesson generation error:', e.message)
          return { lessons: [] }
        }),
        generateJSON(FLASHCARD_PROMPT(contentForGeneration), '', { env: aiEnv }).catch(e => {
          console.error('Flashcard generation error:', e.message)
          return { flashcards: [], cards: [] }
        }),
        generateJSON(QBANK_PROMPT(contentForGeneration), '', { env: aiEnv }).catch(e => {
          console.error('QBank generation error:', e.message)
          return { questions: [], qbank: [] }
        }),
      ])
      generationBatch += 1

      // Process lessons
      for (let li = 0; li < (lessonData.lessons || []).length; li++) {
        const l = lessonData.lessons[li]
        if (!l?.title || !Array.isArray(l.questions) || l.questions.length === 0) continue
        const lessonOrder = (generationBatch - 1) * 10 + li
        const { data: lesson, error: lessonError } = await admin.from('lessons').insert({
          user_id: user.id, document_id: doc.id, title: l.title,
          description: l.description, subject, lesson_order: lessonOrder,
          total_questions: l.questions.length, xp_reward: 20 + li * 5
        }).select().single()
        if (lessonError || !lesson) throw new Error('Could not save a generated lesson.')

        const qRecords = l.questions.map((q, qi) => ({
          lesson_id: lesson.id, question_type: q.type,
          question_text: q.question, options: q.options ? JSON.stringify(q.options) : null,
          correct_answer: q.correct_answer, explanation: q.explanation,
          difficulty: qi < 3 ? 1 : qi < 6 ? 2 : 3, question_order: qi
        }))
        const { error: lessonQuestionsError } = await admin.from('lesson_questions').insert(qRecords)
        if (lessonQuestionsError) throw new Error('Could not save generated lesson questions.')
        lessonsGenerated++
      }

      // Process flashcards
      const fcArr = fcData.flashcards || fcData.cards || []
      if (fcArr.length) {
        const toInsert = fcArr.filter(fc => (fc.front || fc.question || fc.front_text) && (fc.back || fc.answer || fc.back_text)).map(fc => ({
          user_id: user.id, document_id: doc.id,
          front_text: fc.front || fc.question || fc.front_text,
          back_text: fc.back || fc.answer || fc.back_text,
          card_type: fc.type || fc.card_type || 'basic'
        }))
        for (let batch = 0; batch < toInsert.length; batch += insertBatchSize) {
          const { error: fcErr } = await admin.from('flashcards').insert(toInsert.slice(batch, batch + insertBatchSize))
          if (fcErr) throw new Error('Could not save generated flashcards.')
          flashcardsGenerated += Math.min(insertBatchSize, toInsert.length - batch)
        }
      }

      // Process QBank
      const qbArr = qbData.questions || qbData.qbank || []
      if (qbArr.length) {
        const toInsert = qbArr.filter(q => (q.stem || q.question || q.question_stem) && Array.isArray(q.options) && q.options.length >= 2).map(q => {
          const opts = q.options
          const correctOpt = opts.find(o => o.is_correct === true || o.correct === true)
          const correctId = correctOpt?.id || q.correct_option_id
          if (!correctId || !opts.some(option => option.id === correctId)) return null
          return {
            user_id: user.id, document_id: doc.id, subject,
            question_stem: q.stem || q.question || q.question_stem,
            lead_in: q.lead_in || 'Choose the best answer.',
            options: opts,
            correct_option_id: correctId,
            explanation_brief: q.explanation_brief || q.explanation || '',
            explanation_detailed: q.explanation_detailed || q.explanation || '',
            difficulty: q.difficulty || 'medium',
            import_type: 'generated',
          }
        }).filter(Boolean)
        for (let batch = 0; batch < toInsert.length; batch += insertBatchSize) {
          const { error: qbErr } = await admin.from('qbank_questions').insert(toInsert.slice(batch, batch + insertBatchSize))
          if (qbErr) throw new Error('Could not save generated questions.')
          questionsGenerated += Math.min(insertBatchSize, toInsert.length - batch)
        }
      }
    }

    console.log('[Process] Summary - Lessons:', lessonsGenerated, 'Flashcards:', flashcardsGenerated, 'Questions:', questionsGenerated)
    if (lessonsGenerated === 0 && flashcardsGenerated === 0 && questionsGenerated === 0) {
      throw new Error('No study assets could be generated. Your original file remains private; try another readable file or import questions as CSV.')
    }

    const generated = { lessons: lessonsGenerated, questions: questionsGenerated, flashcards: flashcardsGenerated }
    const { error: readyError } = await admin.from('documents')
      .update({ status: 'ready', total_chunks: chunks.length, generated_assets: generated, status_message: null })
      .eq('id', doc.id).eq('user_id', user.id)
    if (readyError) throw new Error('Your document was processed, but its status could not be updated. Please contact support.')

    return Response.json({
      document_id: doc.id,
      status: 'ready',
      generated,
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('[Process] ERROR:', error.message)
    if (activeAdmin && activeDocumentId && activeUserId) {
      await Promise.all([
        activeAdmin.from('lessons').delete().eq('document_id', activeDocumentId).eq('user_id', activeUserId),
        activeAdmin.from('flashcards').delete().eq('document_id', activeDocumentId).eq('user_id', activeUserId),
        activeAdmin.from('qbank_questions').delete().eq('document_id', activeDocumentId).eq('user_id', activeUserId),
        activeAdmin.from('document_chunks').delete().eq('document_id', activeDocumentId).eq('user_id', activeUserId),
      ]).catch(cleanupError => console.error('[Process] Partial asset cleanup failed:', cleanupError.message))
      const { error: statusError } = await activeAdmin.from('documents').update({
        status: 'error',
        status_message: 'Processing failed. Check that the file contains readable text, then upload it again.',
      }).eq('id', activeDocumentId).eq('user_id', activeUserId)
      if (statusError) console.error('[Process] Could not mark the document as failed:', statusError.message)
    }
    const status = error.message?.startsWith('This ') || error.message?.startsWith('We could not') || error.message?.startsWith('No study assets') ? 422 : 500
    return Response.json({ error: error.message || 'Document processing failed. Please try again.' }, { status })
  }
}
