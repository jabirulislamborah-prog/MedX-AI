// Stands in for Supabase and the rate limiter only. Everything that decides
// access to the library — the session check, the plan check, the per-source
// held rule, page reads and reading positions — still runs in the real routes.

const tables = new Map([
  ['profiles', new Map([['gate-test-user', { id: 'gate-test-user', plan: 'all_access' }]])],
])

// Tests can swap the signed-in user (null for the signed-out case) and read
// back the RPCs a route attempted, without turning on a real database.
let currentUser = { id: 'gate-test-user' }
export const rpcCalls = []
const failing = new Set()
let nextId = 1

export function __setUser(user) {
  currentUser = user
}

export function __resetCoachDeps() {
  rpcCalls.length = 0
  currentUser = { id: 'gate-test-user' }
}

// Seed rows for a table (replaces its contents) and clear failure injection.
export function __seed(name, rows = []) {
  const store = new Map()
  for (const row of rows) store.set(row.id ?? `seed-${nextId++}`, { ...row })
  tables.set(name, store)
  failing.delete(name)
}

// Make every operation on a table fail, the way a missing table or a revoked
// grant does in the wild.
export function __failTable(name) {
  failing.add(name)
}

export function __table(name) {
  return [...(tables.get(name)?.values() || [])]
}

function storeFor(name) {
  if (!tables.has(name)) tables.set(name, new Map())
  return tables.get(name)
}

function matches(row, filters) {
  return filters.every(({ field, value }) => row[field] === value)
}

function table(name) {
  const store = storeFor(name)

  function select() {
    const filters = []
    let max = Infinity
    const resolveRows = () => {
      if (failing.has(name)) return { data: null, error: { message: `${name} unavailable` } }
      return { data: [...store.values()].filter((row) => matches(row, filters)).slice(0, max), error: null }
    }
    const query = {
      eq(field, value) {
        filters.push({ field, value })
        return query
      },
      order() {
        return query
      },
      limit(n) {
        max = n
        return query
      },
      then(resolve, reject) {
        return Promise.resolve(resolveRows()).then(resolve, reject)
      },
      async single() {
        const { data, error } = resolveRows()
        if (error) return { data: null, error }
        return data?.[0] ? { data: data[0], error: null } : { data: null, error: { message: `No row in ${name}` } }
      },
      async maybeSingle() {
        const { data, error } = resolveRows()
        if (error) return { data: null, error }
        return { data: data?.[0] ?? null, error: null }
      },
    }
    return query
  }

  return {
    select,
    // Chained like the real client: insert(...).select('id').single() without
    // an await in between, so this must not be async.
    insert(row) {
      if (failing.has(name)) {
        const failure = { data: null, error: { message: `${name} unavailable` } }
        return {
          select: () => ({ single: async () => failure, maybeSingle: async () => failure }),
          then: (resolve) => Promise.resolve(failure).then(resolve),
        }
      }
      // Real tables default their id to a uuid; routes validate session ids.
      // Batch inserts are accepted because routes seed related rows in one call.
      const rows = Array.isArray(row) ? row : [row]
      const savedRows = rows.map((entry) => {
        const id = entry.id ?? crypto.randomUUID()
        const saved = { ...entry, id }
        store.set(id, saved)
        return saved
      })
      return {
        select: () => ({
          single: async () => ({ data: { id: savedRows[0].id }, error: null }),
          maybeSingle: async () => ({ data: savedRows[0], error: null }),
        }),
        then: (resolve) => Promise.resolve({ data: savedRows, error: null }).then(resolve),
      }
    },
    update(patch) {
      const filters = []
      const builder = {
        eq(field, value) {
          filters.push({ field, value })
          return builder
        },
        select() {
          return {
            maybeSingle: async () => {
              if (failing.has(name)) return { data: null, error: { message: `${name} unavailable` } }
              const row = [...store.values()].find((candidate) => matches(candidate, filters))
              if (!row) return { data: null, error: null }
              const updated = { ...row, ...patch }
              store.set(row.id, updated)
              return { data: updated, error: null }
            },
            single: async () => {
              if (failing.has(name)) return { data: null, error: { message: `${name} unavailable` } }
              const row = [...store.values()].find((candidate) => matches(candidate, filters))
              if (!row) return { data: null, error: { message: `No row in ${name}` } }
              const updated = { ...row, ...patch }
              store.set(row.id, updated)
              return { data: updated, error: null }
            },
          }
        },
        then: (resolve) => Promise.resolve({ data: null, error: null }).then(resolve),
      }
      return builder
    },
    async upsert(row, options = {}) {
      if (failing.has(name)) return { data: null, error: { message: `${name} unavailable` } }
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
      getUser: async () => ({ data: { user: currentUser } }),
    },
  }
}

export function createAdminClient() {
  return {
    from: table,
    async rpc(name, args) {
      rpcCalls.push({ name, args })
      if (name === 'record_study_attempt') return { data: 'stub-attempt-id', error: null }
      return { data: null, error: null }
    },
  }
}

export async function apiLimiter() {
  return null
}
