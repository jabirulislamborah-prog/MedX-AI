// Stands in for Supabase and the rate limiter only. Everything that decides
// access to the library — the session check, the plan check, the per-source
// held rule, page reads and reading positions — still runs in the real routes.

const tables = new Map([
  ['profiles', new Map([['gate-test-user', { id: 'gate-test-user', plan: 'all_access' }]])],
])

function storeFor(name) {
  if (!tables.has(name)) tables.set(name, new Map())
  return tables.get(name)
}

function table(name) {
  const store = storeFor(name)
  return {
    select() {
      let filter = null
      const query = {
        eq(field, value) {
          filter = { field, value }
          return query
        },
        async single() {
          const row = [...store.values()].find(candidate => candidate[filter?.field] === filter?.value)
          return row ? { data: row, error: null } : { data: null, error: { message: `No row in ${name}` } }
        },
        async maybeSingle() {
          const row = [...store.values()].find(candidate => candidate[filter?.field] === filter?.value)
          return { data: row ?? null, error: null }
        },
      }
      return query
    },
    async upsert(row, options = {}) {
      const key = options.onConflict || 'id'
      store.set(row[key], { ...(store.get(row[key]) || {}), ...row })
      return { data: row, error: null }
    },
  }
}

// Both are synchronous in the app. The routes await them, which is fine for
// plain objects, but returning a promise here would break the .from() chain.
export function createClient() {
  return {
    auth: {
      getUser: async () => ({ data: { user: { id: 'gate-test-user' } } }),
    },
  }
}

export function createAdminClient() {
  return { from: table }
}

export async function apiLimiter() {
  return null
}
