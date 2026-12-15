// Finds the next FMGE exam date from news headlines (Google News RSS).
// natboard.edu.in sits behind a bot challenge, so we read the press instead and
// only trust a date that at least two different outlets report.
import { NEXT_FMGE } from './exam-date.js'

const FEED_URL = 'https://news.google.com/rss/search?q=FMGE+exam+date+NBEMS&hl=en-IN&gl=IN&ceid=IN:en'
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DATE = `(?:${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?|(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}\\.?(?:,?\\s+(20\\d\\d))?)`
const LEAD = '\\b(?:exam|examination|test|fmge|held|conducted|scheduled(?:\\s+for)?)\\s+(?:on|for|date(?:\\s+is)?:?)\\s+'
const PATTERN = new RegExp(LEAD + DATE, 'gi')
const DAY_MS = 24 * 60 * 60 * 1000
const RECENT_DAYS = 45
const MAX_AHEAD_DAYS = 300

function decode(text) {
  return text.replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1')
    .replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
}

export function parseFeed(xml) {
  const items = []
  for (const [, body] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = decode(body.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '')
    const pubDate = Date.parse(body.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '')
    if (title && Number.isFinite(pubDate)) items.push({ title, pubDate })
  }
  return items
}

// Exam dates a headline states, as YYYY-MM-DD. A date with no year takes the
// first occurrence on or after the article's publication day.
export function datesInHeadline(title, pubDate) {
  if (!/fmge|foreign medical graduate/i.test(title)) return []
  const found = []
  for (const m of title.matchAll(PATTERN)) {
    const month = MONTHS.indexOf((m[1] ?? m[5]).slice(0, 3).toLowerCase())
    const day = Number(m[2] ?? m[4])
    let year = Number(m[3] ?? m[6]) || new Date(pubDate).getUTCFullYear()
    if (month < 0 || day < 1 || day > 31) continue
    let t = Date.UTC(year, month, day)
    if (!(m[3] ?? m[6]) && t < pubDate - DAY_MS) t = Date.UTC(++year, month, day)
    const d = new Date(t)
    if (d.getUTCDate() !== day) continue
    found.push(d.toISOString().slice(0, 10))
  }
  return found
}

function publisher(title) {
  const i = title.lastIndexOf(' - ')
  return (i > 0 ? title.slice(i + 3) : title).trim().toLowerCase()
}

// Picks the upcoming exam date that the most outlets agree on (at least 2).
export function pickExamDate(items, now = new Date()) {
  const nowMs = now.getTime()
  const votes = new Map()
  for (const { title, pubDate } of items) {
    if (pubDate > nowMs + DAY_MS || nowMs - pubDate > RECENT_DAYS * DAY_MS) continue
    for (const date of new Set(datesInHeadline(title, pubDate))) {
      const t = Date.parse(`${date}T23:59:59+05:30`)
      if (t < nowMs || t - nowMs > MAX_AHEAD_DAYS * DAY_MS) continue
      if (!votes.has(date)) votes.set(date, new Set())
      votes.get(date).add(publisher(title))
    }
  }
  const ranked = [...votes].filter(([, outlets]) => outlets.size >= 2)
    .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))
  return ranked.length ? { date: ranked[0][0], outlets: ranked[0][1].size } : null
}

// The next exam for the dashboard: the news-confirmed date when there is one,
// otherwise the hand-set fallback in exam-date.js. Cached for six hours.
export async function resolveNextFmge(now = new Date()) {
  let feed = 'unreachable'
  try {
    const res = await fetch(FEED_URL, {
      headers: { 'user-agent': 'MedDrill/1.0' },
      next: { revalidate: 21600 },
      signal: AbortSignal.timeout(4000),
    })
    feed = res.ok ? 'ok' : `http-${res.status}`
    if (res.ok) {
      const items = parseFeed(await res.text())
      feed = `ok:${items.length}`
      const picked = pickExamDate(items, now)
      if (picked) return { ...NEXT_FMGE, date: picked.date, source: 'news', outlets: picked.outlets, feed }
    }
  } catch {
    // Feed unreachable: fall back to the hand-set value.
  }
  return { ...NEXT_FMGE, source: NEXT_FMGE.date ? 'manual' : null, feed }
}
