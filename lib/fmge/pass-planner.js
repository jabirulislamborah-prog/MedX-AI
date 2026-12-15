// Pass-line planner: from a student's own answers, estimates their FMGE score
// against the 150/300 pass line and ranks the subjects that would add the most
// marks. FMGE is pass/fail, so the goal is crossing 150, not maximising rank.

// Marks per subject in the 300-question paper (published FMGE blueprint).
export const FMGE_BLUEPRINT = Object.freeze({
  Anatomy: 17, Physiology: 17, Biochemistry: 17,
  Pathology: 13, Microbiology: 13, Pharmacology: 13, 'Forensic Medicine': 10,
  Medicine: 33, Psychiatry: 5, Dermatology: 5, Radiotherapy: 5,
  Surgery: 32, Anaesthesia: 5, Orthopaedics: 5, Radiodiagnosis: 5,
  Paediatrics: 15, ENT: 15, Ophthalmology: 15,
  'Obstetrics & Gynaecology': 30, 'Community Medicine': 30,
})
export const TOTAL_MARKS = 300
export const PASS_MARK = 150

// A subject you have barely practised is assumed to sit near the typical
// candidate's level; your own answers pull the estimate away from it.
const PRIOR_ACCURACY = 0.45
const PRIOR_WEIGHT = 8
const STRONG_ACCURACY = 0.75
const MIN_CONFIDENT_ATTEMPTS = 10

const ALIASES = [
  [/^anat/i, 'Anatomy'], [/^physio/i, 'Physiology'], [/^bio ?chem/i, 'Biochemistry'],
  [/^path/i, 'Pathology'], [/^micro/i, 'Microbiology'], [/^pharma/i, 'Pharmacology'],
  [/forensic|^fmt$/i, 'Forensic Medicine'], [/psychiat/i, 'Psychiatry'], [/derma/i, 'Dermatology'],
  [/radiother/i, 'Radiotherapy'], [/radio/i, 'Radiodiagnosis'], [/an(a)?esth/i, 'Anaesthesia'],
  [/ortho/i, 'Orthopaedics'], [/p(a)?ediat/i, 'Paediatrics'], [/^ent$|otorhino/i, 'ENT'],
  [/ophthal/i, 'Ophthalmology'], [/obs|gyn|^obg/i, 'Obstetrics & Gynaecology'],
  [/community|^psm$|^spm$|preventive|social/i, 'Community Medicine'],
  [/surg/i, 'Surgery'], [/medicine/i, 'Medicine'],
]

export function blueprintSubject(name) {
  const clean = String(name || '').replace(/\s+PYQ$/i, '').trim()
  if (!clean) return null
  if (FMGE_BLUEPRINT[clean]) return clean
  for (const [pattern, subject] of ALIASES) if (pattern.test(clean)) return subject
  return null
}

// Standard normal CDF (Abramowitz–Stegun 7.1.26), accurate to ~1e-7.
function normalCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2)
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2
}

// attempts: [{ subject, is_correct }]. Subjects outside the blueprint are ignored.
export function planPassLine(attempts) {
  const tally = new Map(Object.keys(FMGE_BLUEPRINT).map((s) => [s, { attempts: 0, correct: 0 }]))
  for (const a of attempts || []) {
    if (typeof a?.is_correct !== 'boolean') continue
    const subject = blueprintSubject(a.subject)
    if (!subject) continue
    const t = tally.get(subject)
    t.attempts += 1
    if (a.is_correct) t.correct += 1
  }

  let expected = 0
  let variance = 0
  let practisedMarks = 0
  let answered = 0
  const subjects = []
  for (const [subject, marks] of Object.entries(FMGE_BLUEPRINT)) {
    const { attempts: n, correct } = tally.get(subject)
    answered += n
    const accuracy = (correct + PRIOR_ACCURACY * PRIOR_WEIGHT) / (n + PRIOR_WEIGHT)
    expected += marks * accuracy
    // Exam-day luck on `marks` questions, plus how unsure we are of the accuracy itself.
    variance += marks * accuracy * (1 - accuracy) + marks * marks * accuracy * (1 - accuracy) / (n + PRIOR_WEIGHT)
    if (n >= MIN_CONFIDENT_ATTEMPTS) practisedMarks += marks
    subjects.push({
      subject,
      marks,
      attempts: n,
      accuracy: Math.round(accuracy * 100),
      expectedMarks: Math.round(marks * accuracy * 10) / 10,
      gainable: Math.round(Math.max(0, marks * (STRONG_ACCURACY - accuracy)) * 10) / 10,
      practised: n >= MIN_CONFIDENT_ATTEMPTS,
    })
  }

  const score = Math.round(expected)
  const passChance = Math.round(normalCdf((expected - (PASS_MARK - 0.5)) / Math.sqrt(variance)) * 100)
  const focus = subjects.filter((s) => s.gainable > 0)
    .sort((a, b) => b.gainable - a.gainable || b.marks - a.marks)
    .slice(0, 3)

  return {
    hasData: answered > 0,
    answered,
    expectedScore: score,
    marksToPass: Math.max(0, PASS_MARK - score),
    passChance: Math.min(99, Math.max(1, passChance)),
    coverage: Math.round((practisedMarks / TOTAL_MARKS) * 100),
    focus,
    subjects,
  }
}
