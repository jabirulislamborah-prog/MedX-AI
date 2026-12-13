import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const verified = searchParams.get('verified') === '1'
  const next = verified ? '/dashboard' : (searchParams.get('next') ?? '/dashboard')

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

    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      // Arriving through the "verify your email" link proves the address works.
      if (verified) {
        await supabase.auth.updateUser({ data: { email_verification_pending: false } })
      }
      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  // Something went wrong – redirect to login with error
  return NextResponse.redirect(`${origin}/login?error=confirmation_failed`)
}
