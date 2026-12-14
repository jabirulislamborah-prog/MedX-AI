import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { apiLimiter } from '@/lib/security/rate-limit'

export async function GET(request) {
  const rateLimitResult = await apiLimiter(request)
  if (rateLimitResult) return rateLimitResult

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 })

  const admin = createAdminClient()
  const { data: profile, error: profileError } = await admin.from('profiles').select('plan').eq('id', user.id).single()
  if (profileError) return Response.json({ error: 'Could not verify your library access.' }, { status: 503 })
  if (profile?.plan !== 'all_access') {
    return Response.json({ error: 'Curated All-Access is not enabled for this account.' }, { status: 403 })
  }

  const url = new URL(request.url)
  const allowedFilters = ['exam', 'subject', 'year', 'topic', 'asset_type']
  let query = admin.from('curated_assets')
    .select('id,title,description,asset_type,exam,subject,year,topic,labels,content_type,storage_path')
    .eq('publication_status', 'published')
    .eq('medical_review_status', 'approved')
    .order('published_at', { ascending: false })
    .limit(50)

  for (const filter of allowedFilters) {
    const value = url.searchParams.get(filter)
    if (!value) continue
    if (filter === 'year') {
      if (!/^\d{4}$/.test(value)) return Response.json({ error: 'Year must be four digits.' }, { status: 400 })
      query = query.eq(filter, Number(value))
    } else {
      query = query.eq(filter, value.slice(0, 120))
    }
  }

  const { data, error } = await query
  if (error) return Response.json({ error: 'Could not load curated study materials.' }, { status: 500 })
  const assets = await Promise.all((data || []).map(async asset => {
    const { storage_path: storagePath, ...publicAsset } = asset
    if (!storagePath) return publicAsset
    const { data: signed, error: signedUrlError } = await admin.storage.from('curated-assets')
      .createSignedUrl(storagePath, 60 * 10)
    if (signedUrlError || !signed?.signedUrl) {
      console.error('[Curated library] Could not create asset link:', signedUrlError?.message)
      return { ...publicAsset, available: false }
    }
    return { ...publicAsset, url: signed.signedUrl, available: true }
  }))
  return Response.json({ assets }, { headers: { 'Cache-Control': 'private, no-store' } })
}
