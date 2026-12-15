// Pure pool filter for FMGE PYQ items. No imports: testable under plain Node.
function normalise(item) {
  return {
    id: String(item.id),
    subject: String(item.subject || 'FMGE').replace(/\s+PYQ$/i, '').trim(),
    topic: String(item.topic || item.subject || 'General'),
    question: String(item.question || ''),
    options: (Array.isArray(item.options) ? item.options : []).map((option) => ({
      id: String(option.id).toLowerCase(),
      text: String(option.text || ''),
    })),
    correct: String(item.correct || '').toLowerCase(),
    explanation: String(item.explanation || ''),
  }
}

// Keeps only usable FMGE items: tagged, answerable, key present, id unique.
export function buildFmgePool(items) {
  const seen = new Set()
  const pool = []
  for (const raw of items) {
    if (!raw || raw.exam !== 'FMGE') continue
    const item = normalise(raw)
    if (!item.question || item.options.length < 2) continue
    if (!item.options.some((option) => option.id === item.correct)) continue
    if (seen.has(item.id)) continue
    seen.add(item.id)
    pool.push(item)
  }
  return pool
}
