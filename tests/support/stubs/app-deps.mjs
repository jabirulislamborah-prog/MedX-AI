// Stands in for Supabase and the rate limiter only. Everything that decides
// access to the library — the session check, the plan check, the per-source
// held rule and the page reads — still runs in the real route module.

// Both are synchronous in the app. The route awaits them, which is fine for
// plain objects, but returning a promise here would break the .from() chain.
export function createClient() {
  return {
    auth: {
      getUser: async () => ({ data: { user: { id: 'gate-test-user' } } }),
    },
  }
}

export function createAdminClient() {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { plan: 'all_access' }, error: null }),
        }),
      }),
    }),
  }
}

export async function apiLimiter() {
  return null
}
