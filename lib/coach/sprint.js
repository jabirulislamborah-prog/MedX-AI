// Sprint Mode — deterministic "maximum ROI in N minutes" planner.
//
// Pure functions only: no AI, no quota, no database. The route feeds it the
// coach snapshot plus the bundled question bank and gets back a plan whose
// steps always add up to the exact minutes the learner has. AI is never needed
// for the decision, so a provider outage (or a free plan with no tutor quota
// left) still answers "I have five minutes" correctly.
//
// Ranking: ROI = weakness x yield x fixability-in-budget.
//   - a weak topic's priority already weighs weakness, evidence, recency and
//     high-yield, so it is used directly;
//   - due flashcards get a small bonus in short windows because recall is
//     cheap to start and expensive to postpone;
//   - a recently missed topic is a cheaper fix than an untested one;
//   - a learner with no history starts from the highest-yield opening topic
//     for their exam target.

export const SPRINT_MIN_MINUTES = 1
export const SPRINT_MAX_MINUTES = 120
export const SPRINT_PRESETS = [5, 10, 15, 25, 45]

export function validateSprintMinutes(value) {
  const minutes = typeof value === 'string' && value.trim() !== '' && /^\d+$/.test(value.trim())
    ? Number(value.trim())
    : value
  if (!Number.isInteger(minutes)) {
    return { valid: false, error: 'Minutes must be a whole number.' }
  }
  if (minutes < SPRINT_MIN_MINUTES || minutes > SPRINT_MAX_MINUTES) {
    return { valid: false, error: `Choose between ${SPRINT_MIN_MINUTES} and ${SPRINT_MAX_MINUTES} minutes.` }
  }
  return { valid: true, minutes }
}

// Deep link back to the drill for a scored topic.
export function topicHref(item = {}) {
  const source = item.source || 'general'
  const subject = item.subject || ''
  const topic = item.topic || ''
  if (source === 'materials') {
    const documentId = item.documentId || item.document_id || null
    return documentId
      ? `/qbank?source=materials&doc=${encodeURIComponent(documentId)}`
      : '/qbank?source=materials'
  }
  if (source === 'curated') {
    return `/qbank?source=curated&subject=${encodeURIComponent(subject)}`
  }
  if (source === 'simulate') return '/simulate'
  if (source === 'lesson') return '/learn'
  // Topic alone, never topic + exam: a topic's questions can be labelled with
  // a different exam than the attempt that produced the weak spot, and the
  // combined filter then lands on an empty session. The topic is the unit the
  // coach ranks, so it is the unit the drill opens.
  const params = new URLSearchParams({ source: 'general' })
  if (topic) params.set('topic', topic)
  return `/qbank?${params.toString()}`
}

export const FLASHCARDS_HREF = '/flashcards?source=materials'

// Profile targets are stored as free labels ("NEET PG", "USMLE Step 1", ...).
export function examCode(examTarget) {
  const value = String(examTarget || '').toLowerCase()
  if (value.includes('neet')) return 'neet'
  if (value.includes('plab')) return 'plab'
  if (value.includes('amc')) return 'amc'
  if (value.includes('usmle')) return 'usmle'
  return null
}

// Highest-yield opening topic for a learner with no practice history: the topic
// with the most questions in their exam's bank, so it is both representative
// and guaranteed to have questions to drill.
export function pickStarterTopic(questions = [], examTarget = null) {
  if (!Array.isArray(questions) || questions.length === 0) return null
  const code = examCode(examTarget)
  const matching = code
    ? questions.filter((q) => String(q.exam || '').toLowerCase() === code)
    : []
  const pool = matching.length ? matching : questions
  const counts = new Map()
  for (const q of pool) {
    const subject = String(q.subject || 'General').trim() || 'General'
    const topic = String(q.topic || subject).trim() || subject
    const key = `${subject}|||${topic}`
    const entry = counts.get(key) || { subject, topic, count: 0, exam: q.exam || null }
    entry.count += 1
    counts.set(key, entry)
  }
  const ranked = [...counts.values()].sort(
    (a, b) => b.count - a.count || a.subject.localeCompare(b.subject) || a.topic.localeCompare(b.topic),
  )
  if (!ranked.length) return null
  const best = ranked[0]
  return { ...best, href: topicHref({ source: 'general', subject: best.subject, topic: best.topic, exam: best.exam }) }
}

function weakCandidate(item) {
  return {
    mode: 'weak',
    roi: Number(item.priority) || 0,
    focus: {
      subject: item.subject,
      topic: item.topic,
      exam: item.exam || null,
      accuracy: item.mastery ?? item.accuracy ?? 0,
      attempts: item.attempts || 0,
      highYield: item.highYield === true,
      source: item.source || 'general',
      documentId: item.documentId || null,
      href: topicHref(item),
    },
  }
}

function flashcardsCandidate(dueCards, minutes) {
  return {
    mode: 'flashcards',
    roi: Math.min(1, dueCards / 12) * (minutes <= 10 ? 1.05 : 0.85),
    focus: {
      subject: 'Review',
      topic: 'Due flashcards',
      exam: null,
      accuracy: null,
      attempts: 0,
      highYield: false,
      source: 'flashcards',
      dueCards,
      href: FLASHCARDS_HREF,
    },
  }
}

function missedCandidate(item) {
  return {
    mode: 'recent-miss',
    roi: 0.5 + Math.min(0.2, (item.missCount || 1) * 0.02),
    focus: {
      subject: item.subject,
      topic: item.topic,
      exam: item.exam || null,
      accuracy: null,
      attempts: 0,
      highYield: item.highYield === true,
      source: item.source || 'general',
      documentId: item.documentId || null,
      href: topicHref(item),
    },
  }
}

function starterCandidate(starter, examTarget) {
  return {
    mode: 'starter',
    roi: 0.4,
    focus: {
      subject: starter.subject,
      topic: starter.topic,
      exam: starter.exam || null,
      accuracy: null,
      attempts: 0,
      highYield: false,
      source: 'general',
      examTarget: examTarget || null,
      href: starter.href,
    },
  }
}

// Extra time for a longer sprint goes to consolidation, not to a second topic:
// one focus per sprint, however long the window.
function readMinutesFor(minutes) {
  return minutes >= 5 ? Math.min(8, Math.max(2, Math.round(minutes * 0.25))) : 0
}

function reviewMinutesFor(minutes) {
  if (minutes >= 30) return 5
  if (minutes >= 10) return 2
  return 0
}

function drillSteps(focus, minutes) {
  const readMinutes = readMinutesFor(minutes)
  const reviewMinutes = reviewMinutesFor(minutes)
  let drill = minutes - readMinutes - reviewMinutes
  let read = readMinutes
  let review = reviewMinutes
  if (drill < 1) {
    read = 0
    review = 0
    drill = minutes
  }

  const steps = []
  if (read > 0) {
    steps.push({
      minutes: read,
      action: 'Micro-read',
      detail: `Skim the ${focus.topic} section. Only the mechanism and the two facts most likely to be tested.`,
    })
  }
  steps.push({
    minutes: drill,
    action: 'Drill',
    detail: `${drill} ${drill === 1 ? 'question' : 'questions'} on ${focus.topic}. Read every explanation, including the ones you get right.`,
    href: focus.href,
    questions: drill,
  })
  if (review > 0) {
    steps.push({
      minutes: review,
      action: 'Lock it in',
      detail: 'Write the one fact you missed in a single line. That is the takeaway.',
    })
  }

  // The budget must add up exactly; guard against future tweaks drifting.
  const total = steps.reduce((sum, step) => sum + step.minutes, 0)
  if (total !== minutes) {
    steps[steps.length - 1].minutes += minutes - total
  }

  return { steps, questions: drill }
}

function flashcardSteps(dueCards, minutes) {
  const target = Math.max(3, Math.min(dueCards, Math.round(minutes * 2)))
  return [{
    minutes,
    action: 'Recall',
    detail: `Review ${target} due ${target === 1 ? 'card' : 'cards'}. Say the answer out loud before flipping — recall, don't re-read.`,
    href: FLASHCARDS_HREF,
    cards: target,
  }]
}

export function buildSprintPlan({ snapshot = {}, minutes, qbankQuestions = [] } = {}) {
  const check = validateSprintMinutes(minutes)
  if (!check.valid) return null
  const budget = check.minutes

  const weak = Array.isArray(snapshot.weak) ? snapshot.weak : []
  const dueCards = Number(snapshot.dueCards) || 0
  const misses = Array.isArray(snapshot.recentMisses) ? snapshot.recentMisses : []
  const examTarget = snapshot.examTarget || null

  const candidates = []
  for (const item of weak) {
    if (item && item.topic) candidates.push(weakCandidate(item))
  }
  if (dueCards >= 4) candidates.push(flashcardsCandidate(dueCards, budget))
  if (misses.length) candidates.push(missedCandidate(misses[0]))
  const starter = pickStarterTopic(qbankQuestions, examTarget)
  if (starter) candidates.push(starterCandidate(starter, examTarget))

  // No history and no question bank to fall back on: still answer honestly.
  if (!candidates.length) {
    return {
      minutes: budget,
      mode: 'empty',
      oneThing: budget <= 5,
      title: `Your next ${budget} ${budget === 1 ? 'minute' : 'minutes'}`,
      headline: 'Nothing scored yet — start with a short QBank set.',
      why: 'Drilly needs a few graded answers before it can rank your weak spots, and five questions is enough to start.',
      focus: null,
      steps: [{
        minutes: budget,
        action: 'Start',
        detail: 'Open the QBank and answer as many questions as fit. Drilly learns from every one.',
        href: '/qbank',
      }],
      href: '/qbank',
    }
  }

  candidates.sort((a, b) => b.roi - a.roi || String(a.mode).localeCompare(String(b.mode)))
  const chosen = candidates[0]
  const focus = chosen.focus

  let steps
  let questions = 0
  if (chosen.mode === 'flashcards') {
    steps = flashcardSteps(dueCards, budget)
  } else {
    const plan = drillSteps(focus, budget)
    steps = plan.steps
    questions = plan.questions
  }

  let headline
  let why
  if (chosen.mode === 'weak') {
    headline = `${focus.topic} — ${focus.accuracy}% correct over ${focus.attempts} ${focus.attempts === 1 ? 'answer' : 'answers'}.`
    why = `${focus.highYield ? 'High-yield in your question banks. ' : ''}It is your weakest scored topic, so the marks per minute here are the highest you have.`
  } else if (chosen.mode === 'flashcards') {
    headline = `${dueCards} cards are due — recall beats re-reading.`
    why = 'Spaced repetition schedules cards for the moment you are about to forget them, so a few minutes now saves much more later.'
  } else if (chosen.mode === 'recent-miss') {
    headline = `You missed ${focus.topic} recently — go back to it while it is fresh.`
    why = 'A fresh miss is the cheapest thing to fix: the explanation is still close and one short pass usually closes it.'
  } else {
    headline = `Start with ${focus.topic} — the highest-yield opening topic for ${examTarget || 'your exam'}.`
    why = 'You do not have enough scored history for Drilly to rank weak spots yet, so this starts where most marks are won.'
  }

  return {
    minutes: budget,
    mode: chosen.mode,
    oneThing: budget <= 5,
    title: `Your next ${budget} ${budget === 1 ? 'minute' : 'minutes'}`,
    headline,
    why,
    focus,
    steps,
    questions,
    href: focus.href,
  }
}
