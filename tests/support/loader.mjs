// Resolve the app's '@/...' imports to local stubs so the real curated-text
// route can be imported by plain Node. The route under test is the exact file
// the app serves; only Supabase and the rate limiter are stood in for, so the
// authorization decision, the held rule and the page loading all still run.
const STUB = new URL('./stubs/app-deps.mjs', import.meta.url).href

const MAP = {
  '@/lib/supabase/server': STUB,
  '@/lib/supabase/admin': STUB,
  '@/lib/security/rate-limit': STUB,
}

export async function resolve(specifier, context, nextResolve) {
  const mapped = MAP[specifier]
  if (mapped) return { url: mapped, shortCircuit: true, format: 'module' }
  return nextResolve(specifier, context)
}
