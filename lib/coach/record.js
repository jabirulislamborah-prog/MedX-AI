// Records one graded attempt into study_attempts through the service-role RPC.
//
// The caller must grade the answer first: isCorrect is what the server decided
// against the stored key, never a value that came from the browser. Recording
// is best-effort — a coach-memory write must never break answering a question.
// Before migration 010 is applied the RPC does not exist, so a failure here is
// logged and swallowed; the answer still returns normally.
export async function recordStudyAttempt(admin, attempt) {
  const {
    userId,
    source,
    subject = null,
    topic = null,
    exam = null,
    questionKey,
    isCorrect,
    highYield = false,
    timeTakenMs = 0,
  } = attempt || {}

  if (!userId || !source || !questionKey || typeof isCorrect !== 'boolean') {
    return { ok: false, reason: 'invalid' }
  }
  if (!admin || typeof admin.rpc !== 'function') {
    return { ok: false, reason: 'unavailable' }
  }

  try {
    const { data, error } = await admin.rpc('record_study_attempt', {
      p_user_id: userId,
      p_source: source,
      p_subject: subject,
      p_topic: topic,
      p_exam: exam,
      p_question_key: String(questionKey).slice(0, 160),
      p_is_correct: isCorrect,
      p_high_yield: highYield === true,
      p_time_taken_ms: Math.max(0, Math.min(600000, Math.round(Number(timeTakenMs) || 0))),
    })
    if (error) {
      console.error('[Coach] Could not record study attempt:', error.message)
      return { ok: false, reason: 'error' }
    }
    return { ok: true, id: data || null }
  } catch (e) {
    console.error('[Coach] Could not record study attempt:', e.message)
    return { ok: false, reason: 'error' }
  }
}
