const FREE_POLICY = Object.freeze({
  monthlyUploads: 5,
  aiDocuments: 1,
  tutorMessages: 20,
  maxFileBytes: 10 * 1024 * 1024,
  maxExtractedChars: 15_000,
  maxTutorMessageChars: 2_000,
})

const PAID_POLICY = Object.freeze({
  monthlyUploads: 20,
  aiDocuments: 10,
  tutorMessages: 300,
  maxFileBytes: 25 * 1024 * 1024,
  maxExtractedChars: 75_000,
  maxTutorMessageChars: 4_000,
})

export function getAIUsagePolicy(plan) {
  return ['pro', 'annual', 'all_access'].includes(plan) ? PAID_POLICY : FREE_POLICY
}

export function getNextUsageResetAt(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString()
}

export async function reserveAIUsage(admin, userId, plan, usageType) {
  const policy = getAIUsagePolicy(plan)
  const limit = usageType === 'ai_document' ? policy.aiDocuments
    : usageType === 'tutor_message' ? policy.tutorMessages
      : usageType === 'upload' ? policy.monthlyUploads
        : null

  if (!Number.isInteger(limit) || limit < 1) return { ok: false, unavailable: true }

  if (usageType === 'ai_document' || usageType === 'upload') {
    const reservationParams = {
      p_user_id: userId,
      p_ai_monthly_limit: usageType === 'ai_document' ? limit : null,
      p_upload_monthly_limit: policy.monthlyUploads,
      p_usage_type: usageType,
    }
    const { data: reservation, error } = await admin.rpc('reserve_ai_document_usage', reservationParams)

    if (error) {
      console.error('[AI usage] Could not reserve monthly usage:', error.message)
      return { ok: false, unavailable: true }
    }
    if (!reservation?.ok) {
      return {
        ok: false,
        limit: reservation?.limit ?? limit,
        usageType: reservation?.usage_type || usageType,
        resetAt: getNextUsageResetAt(),
      }
    }

    return {
      ok: true,
      used: reservation.used,
      limit,
      remaining: limit === null ? null : Math.max(0, limit - reservation.used),
      resetAt: getNextUsageResetAt(),
    }
  }

  const { data: used, error } = await admin.rpc('reserve_ai_usage', {
    p_user_id: userId,
    p_usage_type: usageType,
    p_monthly_limit: limit,
  })

  if (error) {
    console.error('[AI usage] Could not reserve monthly usage:', error.message)
    return { ok: false, unavailable: true }
  }

  if (used === null || used === undefined) {
    return { ok: false, limit, resetAt: getNextUsageResetAt() }
  }

  return { ok: true, used, limit, remaining: Math.max(0, limit - used), resetAt: getNextUsageResetAt() }
}
