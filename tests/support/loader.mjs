// Resolve the app's '@/...' imports to local stubs so the real curated-text
// route can be imported by plain Node. The route under test is the exact file
// the app serves; only Supabase and the rate limiter are stood in for, so the
// authorization decision, the held rule and the page loading all still run.
const STUB = new URL('./stubs/app-deps.mjs', import.meta.url).href

const MAP = {
  '@/lib/supabase/server': STUB,
  '@/lib/supabase/admin': STUB,
  '@/lib/security/rate-limit': STUB,
  // Real modules (no Supabase inside) resolved for routes under test.
  '@/lib/security/validation': new URL('../../lib/security/validation.js', import.meta.url).href,
  '@/lib/data/qbank': new URL('../../lib/data/qbank.js', import.meta.url).href,
  '@/lib/coach/record': new URL('../../lib/coach/record.js', import.meta.url).href,
  '@/lib/coach/snapshot': new URL('../../lib/coach/snapshot.js', import.meta.url).href,
  '@/lib/coach/sprint': new URL('../../lib/coach/sprint.js', import.meta.url).href,
  '@/lib/study/weak-spots': new URL('../../lib/study/weak-spots.js', import.meta.url).href,
}

export async function resolve(specifier, context, nextResolve) {
  const mapped = MAP[specifier]
  if (mapped) return { url: mapped, shortCircuit: true, format: 'module' }
  // Match Next's '@/...' alias so routes can import ordinary lib modules.
  if (specifier.startsWith('@/')) {
    const subpath = specifier.slice(2)
    const withExtension = /\.[cm]?jsx?$/.test(subpath) ? subpath : `${subpath}.js`
    return nextResolve(new URL(`../../${withExtension}`, import.meta.url).href, context)
  }
  return nextResolve(specifier, context)
}
