import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { mustResetPassword, safeNext } from '@/lib/auth/oauth'

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const verified = searchParams.get('verified') === '1'
  let next = verified ? '/dashboard' : safeNext(searchParams.get('next'))

  if (code) {
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll() { return cookieStore.getAll() },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          },
        },
      }
    )

    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      const user = data.user
      const byEmailLink = verified || next === '/reset-password'
      // Arriving through an emailed link proves the address works.
      if (verified) {
        await supabase.auth.updateUser({ data: { email_verification_pending: false } })
      }
      if (byEmailLink || mustResetPassword(user)) {
        const changes = { app_metadata: { email_proven: true } }
        if (!byEmailLink) changes.password = `${crypto.randomUUID()}${crypto.randomUUID()}`
        const { error: adminError } = await createAdminClient().auth.admin.updateUserById(user.id, changes)
        if (!byEmailLink) {
          const { error: signOutError } = await supabase.auth.signOut({ scope: 'others' })
          // Never leave a session open on an account someone else may control.
          if (adminError || signOutError) {
            await supabase.auth.signOut({ scope: 'local' })
            return NextResponse.redirect(`${origin}/login?error=confirmation_failed`)
          }
        }
      }
      if (!byEmailLink) {
        const { data: profile } = await supabase.from('profiles').select('onboarding_complete').eq('id', user.id).maybeSingle()
        if (profile && !profile.onboarding_complete) next = '/onboarding'
      }
      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  // Something went wrong – redirect to login with error
  return NextResponse.redirect(`${origin}/login?error=confirmation_failed`)
}
