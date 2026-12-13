import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'

async function collectStoragePaths(admin, prefix, depth = 0) {
  if (depth > 2) return []
  const { data: entries } = await admin.storage.from('documents').list(prefix, { limit: 1000 })
  if (!entries?.length) return []

  const paths = []
  for (const entry of entries) {
    const entryPath = `${prefix}/${entry.name}`
    if (entry.id === null) {
      paths.push(...await collectStoragePaths(admin, entryPath, depth + 1))
    } else {
      paths.push(entryPath)
    }
  }
  return paths
}

export async function POST(request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (origin) {
    try {
      if (new URL(origin).host !== host) {
        return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 })
      }
    } catch {
      return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 })
    }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'You must be signed in to delete your account.' }, { status: 401 })
  }

  const admin = createAdminClient()

  try {
    const paths = await collectStoragePaths(admin, user.id)
    if (paths.length) {
      await admin.storage.from('documents').remove(paths)
    }
  } catch (error) {
    console.error('[account deletion] Could not remove stored files:', error?.message)
  }

  // battles reference auth.users without ON DELETE CASCADE, so clear them first.
  const { error: battleError } = await admin
    .from('battles')
    .delete()
    .or(`creator_id.eq.${user.id},opponent_id.eq.${user.id},winner_id.eq.${user.id}`)

  if (battleError) {
    console.error('[account deletion] Could not remove battles:', battleError.message)
    return NextResponse.json({ error: 'Could not delete your account. Please contact support.' }, { status: 500 })
  }

  const { error } = await admin.auth.admin.deleteUser(user.id)
  if (error) {
    console.error('[account deletion] Could not delete auth user:', error.message)
    return NextResponse.json({ error: 'Could not delete your account. Please contact support.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
