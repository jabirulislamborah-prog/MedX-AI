// Picks the onboarding drill: short questions first, so a new learner can read
// and answer one quickly. Pure, so it is testable under plain Node.
export const SAMPLE_SIZE = 5

export function samplePool(pool, weakSubject, size = SAMPLE_SIZE) {
  const wanted = String(weakSubject || '').toLowerCase()
  const matching = pool.filter((item) => item.subject.toLowerCase() === wanted)
  const source = matching.length >= size ? matching : pool
  const length = (item) => item.question.length + item.options.reduce((sum, option) => sum + option.text.length, 0)
  // Shortest 20, then a random handful, so two people do not see the same five.
  return [...source].sort((a, b) => length(a) - length(b)).slice(0, 20)
    .map((item) => [Math.random(), item]).sort((a, b) => a[0] - b[0])
    .slice(0, size).map(([, item]) => item)
}
