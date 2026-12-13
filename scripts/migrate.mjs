/**
 * DB Migration Script — run with: node scripts/migrate.mjs
 * Applies all missing column additions to the Supabase database.
 */
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

// Load .env.local manually
try {
  const env = readFileSync(resolve(__dirname, '../.env.local'), 'utf-8')
  for (const line of env.split('\n')) {
    const [key, ...rest] = line.split('=')
    if (key && rest.length) process.env[key.trim()] = rest.join('=').trim()
  }
} catch {}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('❌ Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
})

const MIGRATIONS = [
  {
    name: 'Add avatar_config to profiles',
    sql: `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_config TEXT;`
  },
  {
    name: 'Add onboarding_complete to profiles',
    sql: `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS onboarding_complete BOOLEAN DEFAULT FALSE;`
  },
  {
    name: 'Add hearts to profiles',
    sql: `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS hearts INTEGER DEFAULT 5;`
  },
  {
    name: 'Add email to profiles (for profile page display)',
    sql: `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS email TEXT;`
  },
]

async function runMigrations() {
  console.log('🚀 Running DB migrations...\n')
  
  for (const migration of MIGRATIONS) {
    process.stdout.write(`  → ${migration.name}... `)
    try {
      const { error } = await supabase.rpc('exec_sql', { sql: migration.sql })
      if (error) {
        // Try direct REST fallback — exec_sql may not exist, use pg_query
        const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/exec_sql`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SERVICE_ROLE_KEY,
            'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
          },
          body: JSON.stringify({ sql: migration.sql })
        })
        if (!res.ok) {
          const text = await res.text()
          console.log(`⚠️  (may already exist) ${text.substring(0, 80)}`)
        } else {
          console.log('✅')
        }
      } else {
        console.log('✅')
      }
    } catch (e) {
      console.log(`⚠️  ${e.message?.substring(0, 80)}`)
    }
  }

  // Verify columns exist by doing a test select
  console.log('\n🔍 Verifying columns...')
  const { data, error } = await supabase
    .from('profiles')
    .select('id, avatar_config, onboarding_complete, hearts, email')
    .limit(1)

  if (error) {
    console.error('\n❌ Verification FAILED:', error.message)
    console.log('\n⚠️  The exec_sql RPC may not be enabled in your Supabase project.')
    console.log('👉 Please run the following SQL manually in Supabase SQL Editor:\n')
    for (const m of MIGRATIONS) {
      console.log(`   -- ${m.name}`)
      console.log(`   ${m.sql}\n`)
    }
  } else {
    console.log('✅ All columns verified successfully!')
    if (data?.[0]) console.log('   Sample row keys:', Object.keys(data[0]).join(', '))
  }
}

runMigrations().catch(e => {
  console.error('Migration script crashed:', e)
  process.exit(1)
})
