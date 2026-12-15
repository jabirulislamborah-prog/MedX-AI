// Coach snapshot — loads everything the coach reasons about, once, and composes
// it into the shape the API, the dashboard and the chat prompt all consume.
//
// The database client is injected so this stays testable without Supabase and
// so callers decide the scope: every route passes the session user's id and
// queries are filtered on it, never on a client-supplied id.
//
// Reads are deliberately tolerant. study_attempts only exists after migration
// 010 is applied, so before that the coach still works from qbank_attempts,
// lessons and flashcard reviews instead of failing the page.
import { computeWeakSpots } from '../study/weak-spots.js'
import { FLASHCARDS_HREF, pickStarterTopic, topicHref } from './sprint.js'
import { planPassLine } from '../fmge/pass-planner.js'

const UNIFIED_LIMIT = 1000
const LEGACY_LIMIT = 500
const REVIEW_LIMIT = 200

async function rows(query) {
  try {
    const { data, error } = await query
    if (error) {
      console.error('[Coach] Query failed:', error.message)
      return []
    }
    return Array.isArray(data) ? data : data ? [data] : []
  } catch (e) {
    console.error('[Coach] Query failed:', e.message)
    return []
  }
}

async function single(query) {
  try {
    const { data, error } = await query
    if (error) return null
    return data || null
  } catch {
    return null
  }
}

function embeddedLesson(row) {
  const lesson = Array.isArray(row?.lessons) ? row.lessons[0] : row?.lessons
  return lesson || null
}

function embeddedSubject(row) {
  const documents = Array.isArray(row?.documents) ? row.documents[0] : row?.documents
  return documents?.subject || 'General'
}

// One flat attempt list across every source that can be scored.
function collectAttempts({ unified, legacy, lineageQuestions, lessonRows }) {
  const attempts = []

  for (const row of unified) {
    if (!row || typeof row.is_correct !== 'boolean') continue
    attempts.push({
      source: row.source || 'general',
      subject: row.subject || 'General',
      topic: row.topic || row.subject || 'General',
      exam: row.exam || null,
      question_key: row.question_key,
      is_correct: row.is_correct,
      high_yield: row.high_yield === true,
      document_id: null,
      created_at: row.created_at,
    })
  }

  // Materials answers were recorded before this table existed; they carry the
  // question's own subject/topic through qbank_questions.
  const questionById = new Map((lineageQuestions || []).map((q) => [q.id, q]))
  for (const row of legacy) {
    const question = questionById.get(row?.question_id)
    if (!question) continue
    attempts.push({
      source: 'materials',
      subject: question.subject || 'General',
      topic: question.topic || question.subject || 'General',
      exam: question.exam || null,
      question_key: `materials-${row.question_id}`,
      is_correct: row.is_correct === true,
      high_yield: question.high_yield === true,
      document_id: question.document_id || null,
      created_at: row.created_at,
    })
  }

  for (const row of lessonRows) {
    if (!row || typeof row.is_correct !== 'boolean') continue
    const lesson = embeddedLesson(row)
    const subject = lesson?.subject || 'General'
    attempts.push({
      source: 'lesson',
      subject,
      topic: lesson?.title || subject,
      exam: null,
      question_key: `lesson-${row.lesson_id}-${row.question_id}`,
      is_correct: row.is_correct,
      high_yield: false,
      document_id: null,
      created_at: row.created_at || new Date(0).toISOString(),
    })
  }

  return attempts
}

// Missed questions still worth a second look, newest first and deduplicated so
// one hard question does not fill the list.
function collectRecentMisses(attempts, limit = 10) {
  const byKey = new Map()
  for (const attempt of attempts) {
    if (attempt.is_correct) continue
    const key = attempt.question_key || `${attempt.source}-${attempt.subject}-${attempt.topic}`
    const entry = byKey.get(key)
    if (entry) {
      entry.missCount += 1
      if (new Date(attempt.created_at) > new Date(entry.created_at)) entry.created_at = attempt.created_at
    } else {
      byKey.set(key, { ...attempt, missCount: 1 })
    }
  }
  return [...byKey.values()]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit)
}

export function buildNextAction(snapshot, qbankQuestions = []) {
  const weak = snapshot?.weak?.[0]
  if (weak) {
    return {
      kind: 'drill',
      label: `Drill ${weak.topic}`,
      detail: `${weak.mastery ?? weak.accuracy}% correct over ${weak.attempts} ${weak.attempts === 1 ? 'answer' : 'answers'}. Fix this first.`,
      href: topicHref(weak),
      topic: weak.topic,
      subject: weak.subject,
    }
  }
  if ((snapshot?.dueCards || 0) >= 4) {
    return {
      kind: 'flashcards',
      label: `Review ${snapshot.dueCards} due cards`,
      detail: 'Recall is cheaper than re-reading, and these are scheduled for today.',
      href: FLASHCARDS_HREF,
      topic: 'Due flashcards',
      subject: 'Review',
    }
  }
  const missed = snapshot?.recentMisses?.[0]
  if (missed) {
    return {
      kind: 'revisit',
      label: `Revisit ${missed.topic}`,
      detail: 'You missed this recently — close it before it fades.',
      href: topicHref(missed),
      topic: missed.topic,
      subject: missed.subject,
    }
  }
  const starter = pickStarterTopic(qbankQuestions, snapshot?.examTarget)
  if (starter) {
    return {
      kind: 'start',
      label: `Start with ${starter.topic}`,
      detail: `The highest-yield opening topic for ${snapshot?.examTarget || 'your exam'} — about five questions.`,
      href: starter.href,
      topic: starter.topic,
      subject: starter.subject,
    }
  }
  return null
}

export async function loadCoachSnapshot(db, userId, options = {}) {
  if (!db || !userId) throw new Error('A database client and user id are required')
  const now = options.now instanceof Date ? options.now : new Date()
  const qbankQuestions = Array.isArray(options.qbankQuestions) ? options.qbankQuestions : []

  const [profile, unified, legacy, lineageQuestions, lessonRows, cards, reviews] = await Promise.all([
    single(db.from('profiles').select('plan,exam_target,streak_days').eq('id', userId).maybeSingle()),
    rows(db.from('study_attempts')
      .select('source,subject,topic,exam,question_key,is_correct,high_yield,time_taken_ms,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(UNIFIED_LIMIT)),
    rows(db.from('qbank_attempts')
      .select('question_id,is_correct,time_taken_ms,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(LEGACY_LIMIT)),
    rows(db.from('qbank_questions')
      .select('id,subject,topic,exam,high_yield,document_id')
      .eq('user_id', userId)
      .limit(UNIFIED_LIMIT)),
    // lesson_progress has created_at (not completed_at); asking for the wrong
    // column made PostgREST reject the whole query and silently dropped every
    // lesson attempt from the coach's evidence.
    rows(db.from('lesson_progress')
      .select('lesson_id,question_id,is_correct,created_at,lessons(subject,title)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(300)),
    // The live flashcards table has no review_count column. Selecting it made
    // the cards query fail outright, so every card-based weak spot vanished.
    // Struggling cards are counted from flashcard_reviews below instead.
    rows(db.from('flashcards')
      .select('id,document_id,front_text,back_text,ease_factor,interval_days,repetitions,next_review_at,documents(subject)')
      .eq('user_id', userId)
      .limit(LEGACY_LIMIT)),
    rows(db.from('flashcard_reviews')
      .select('flashcard_id,rating,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(REVIEW_LIMIT)),
  ])

  const attempts = collectAttempts({ unified, legacy, lineageQuestions, lessonRows })

  // Per-card review evidence, so a card the learner keeps rating "Again" reads
  // as weak even though no stored counter says so.
  const reviewsByCard = new Map()
  for (const review of reviews) {
    const id = review?.flashcard_id
    if (!id) continue
    const entry = reviewsByCard.get(id) || { total: 0, low: 0 }
    entry.total += 1
    if (Number(review.rating) <= 2) entry.low += 1
    reviewsByCard.set(id, entry)
  }

  const enrichedCards = cards.map((card) => {
    const evidence = reviewsByCard.get(card.id) || { total: 0, low: 0 }
    const subject = embeddedSubject(card)
    return {
      id: card.id,
      front: card.front_text || null,
      back: card.back_text || null,
      subject,
      topic: subject,
      ease_factor: card.ease_factor,
      interval_days: card.interval_days,
      repetitions: card.repetitions,
      next_review_at: card.next_review_at,
      low_rating_count: evidence.low,
      review_count: evidence.total,
    }
  })

  const base = computeWeakSpots({ attempts, cards: enrichedCards, reviews, now })
  const recentMisses = collectRecentMisses(attempts)

  const weekAgo = now.getTime() - 7 * 86400000
  const week = attempts.filter((a) => new Date(a.created_at).getTime() >= weekAgo)
  const weekCorrect = week.filter((a) => a.is_correct).length

  const snapshot = {
    ...base,
    recentMisses,
    accuracy7d: week.length ? Math.round((weekCorrect / week.length) * 100) : null,
    attempts7d: week.length,
    examTarget: profile?.exam_target || null,
    plan: profile?.plan || 'free',
    hasData: attempts.length > 0 || reviews.length > 0,
    generatedAt: now.toISOString(),
  }
  snapshot.nextAction = buildNextAction(snapshot, qbankQuestions)
  snapshot.passPlan = planPassLine(attempts)
  return snapshot
}
