import { createClient } from '@/lib/supabase/server'
import { rateLimiter } from '@/lib/security/rate-limit'

// Verification links are the only auth email this app still sends, so keep a
// tight budget: the Supabase mailer is shared by the whole project.
const verifyEmailLimiter = rateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 3,
  blockDuration: 60 * 60 * 1000,
  keyPrefix: 'rl:verify-email:',
})

export async function POST(request) {
  const limited = await verifyEmailLimiter(request)
  if (limited) return limited

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user?.email) {
    return Response.json({ ok: false, error: 'Sign in first, then send the verification link.' }, { status: 401 })
  }

  if (!user.user_metadata?.email_verification_pending) {
    return Response.json({ ok: true, alreadyVerified: true })
  }

  const origin = new URL(request.url).origin
  const { error } = await supabase.auth.signInWithOtp({
    email: user.email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${origin}/auth/callback?verified=1`,
    },
  })

  if (error) {
    if (/rate limit|too many/i.test(error.message)) {
      return Response.json({
        ok: false,
        retryable: true,
        error: 'Verification emails are temporarily limited. Please try again in an hour.',
      }, { status: 429 })
    }
    console.error('verify-email: send failed', error)
    return Response.json({
      ok: false,
      retryable: true,
      error: 'We could not send the link right now. Please try again later.',
    }, { status: 502 })
  }

  return Response.json({ ok: true })
}
