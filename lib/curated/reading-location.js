// The reader's address. Subject keys contain spaces, ampersands and brackets,
// so both directions go through URLSearchParams rather than string building.
export const CURATED_PATH = '/curated'

export function parseReadingLocation(search) {
  const params = new URLSearchParams(search || '')
  const subject = (params.get('subject') || '').trim()
  const page = Number(params.get('page'))
  if (!subject || !Number.isInteger(page) || page < 1) return null
  return { subject, page }
}

export function buildReadingLocation(subject, page) {
  const params = new URLSearchParams({ subject: String(subject), page: String(page) })
  return `${CURATED_PATH}?${params}`
}
