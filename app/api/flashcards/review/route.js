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
  const docId = url.searchParams.get('doc')
  
  // Validate docId if provided
  if (docId) {
    const docValidation = validateUUID(docId)
    if (!docValidation.valid) {
      return Response.json({ error: 'Invalid document ID' }, { status: 400 })
    }
  }
  
  let query = supabase.from('flashcards').select('id,document_id,front_text,back_text,card_type,ease_factor,interval_days,repetitions,next_review_at,documents(title)')
    .eq('user_id', user.id)
  
  if (docId) {
    query = query.eq('document_id', docId)
  }
  
  const { data, error } = await query.order('next_review_at').limit(50)
  if (error) return Response.json({ error: 'Could not load your flashcards' }, { status: 500 })
  return Response.json({ cards: data || [] }, { headers: { 'Cache-Control': 'private, no-store' } })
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
    return Response.json({ error: 'Invalid review request' }, { status: 400 })
  }
  const { card_id, rating } = body || {}
  const requestId = request.headers.get('Idempotency-Key')
  
  // Validate card_id
  if (!card_id) {
    return Response.json({ error: 'Card ID is required' }, { status: 400 })
  }
  
  const cardIdValidation = validateUUID(card_id)
  if (!cardIdValidation.valid) {
    return Response.json({ error: 'Invalid card ID' }, { status: 400 })
  }
  
  if (!validateUUID(requestId).valid) {
    return Response.json({ error: 'A valid Idempotency-Key UUID is required' }, { status: 400 })
  }

  // Validate rating
  if (rating === undefined || rating === null) {
    return Response.json({ error: 'Rating is required' }, { status: 400 })
  }
  
  const ratingValidation = validateNumber(rating, { min: 1, max: 4, name: 'Rating' })
  if (!ratingValidation.valid || !Number.isInteger(Number(rating))) {
    return Response.json({ error: ratingValidation.error }, { status: 400 })
  }
  
  const admin = createAdminClient()
  const { data: result, error: reviewError } = await admin.rpc('record_flashcard_review', {
    uid: user.id,
    target_card_id: card_id,
    target_request_id: requestId,
    target_rating: ratingValidation.sanitized,
  })
  if (reviewError) {
    if (reviewError.message?.includes('Card not found')) return Response.json({ error: 'Card not found' }, { status: 404 })
    console.error('[Flashcards] Could not record review:', reviewError.message)
    return Response.json({ error: 'Could not save this review. Please try again.' }, { status: 500 })
  }

  return Response.json({
    success: true,
    already_recorded: result.already_recorded,
    xp_awarded: result.xp_awarded,
    next_review: result.next_review_at,
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
