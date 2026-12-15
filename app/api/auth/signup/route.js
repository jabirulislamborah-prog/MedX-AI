import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { authLimiter } from '@/lib/security/rate-limit'
import { validatePassword } from '@/lib/security/validation'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_NAME_LENGTH = 80
const MAX_EMAIL_LENGTH = 255

function fail(status, message, code = 'signup_failed') {
  return Response.json({ ok: false, error: message, code }, { status })
}

/**
 * Create an account without waiting on a confirmation email.
 *
 * Supabase's default mailer allows only a couple of signup emails per hour for
 * the whole project, so the browser-side `auth.signUp` flow failed with
 * "email rate limit exceeded" (HTTP 429) and the form showed a generic error.
 * Here the account is created and confirmed through the admin API, then the
 * password grant establishes the session cookie so the client can move on to
 * onboarding immediately. The user is asked to verify the address later from
 * the dashboard, which uses a separate, opt-in email.
 */
export async function POST(request) {
  const limited = await authLimiter(request)
  if (limited) return limited

  let body
  try {
    body = await request.json()
  } catch {
    return fail(400, 'Send your name, email and password.', 'invalid_body')
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return fail(400, 'Send your name, email and password.', 'invalid_body')
  }

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''

  if (name.length < 2) {
    return fail(400, 'Name must be at least 2 characters', 'invalid_name')
  }
  if (name.length > MAX_NAME_LENGTH) {
    return fail(400, `Name must be ${MAX_NAME_LENGTH} characters or fewer`, 'invalid_name')
  }
  if (!EMAIL_PATTERN.test(email) || email.length > MAX_EMAIL_LENGTH) {
    return fail(400, 'Please enter a valid email address', 'invalid_email')
  }

  const strength = validatePassword(password)
  if (!strength.valid) {
    return fail(400, strength.error, 'weak_password')
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('signup: SUPABASE_SERVICE_ROLE_KEY is not configured on this deployment')
    return fail(503, 'Signup is not configured on this deployment yet. Please contact support.', 'not_configured')
  }

  let admin
  try {
    admin = createAdminClient()
  } catch (error) {
    console.error('signup: admin client unavailable', error)
    return fail(503, 'Signup is not configured on this deployment yet. Please contact support.', 'not_configured')
  }

  const { data: existing, error: lookupError } = await admin
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle()

  if (lookupError) {
    console.error('signup: profile lookup failed', lookupError)
    return fail(503, 'We could not reach the account service. Please try again in a moment.', 'service_unavailable')
  }
  if (existing) {
    return fail(409, 'An account with this email already exists. Try signing in instead.', 'email_taken')
  }

  let created
  let createError
  try {
    ({ data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: name,
        email_verification_pending: true,
      },
    }))
  } catch (error) {
    console.error('signup: admin.createUser threw', error)
    return fail(502, 'We could not create your account. Nothing was saved — please try again.', 'create_failed')
  }

  if (createError) {
    const message = String(createError.message || '')
    if (/already|registered|exists/i.test(message)) {
      return fail(409, 'An account with this email already exists. Try signing in instead.', 'email_taken')
    }
    if (/invalid.*email|email.*invalid/i.test(message)) {
      return fail(400, 'Please enter a valid email address', 'invalid_email')
    }
    console.error('signup: admin.createUser failed', createError)
    return fail(502, "We couldn't create your account. Nothing was saved, so please try again.", 'create_failed')
  }

  if (!created?.user) {
    return fail(502, 'We could not create your account. Please try again.', 'create_failed')
  }

  // The beta is for FMGE candidates; onboarding lets them change it.
  const { error: examError } = await admin.from('profiles').update({ exam_target: 'FMGE' }).eq('id', created.user.id)
  if (examError) console.error('signup: could not set the default exam', examError.message)

  // Establish the session so the browser lands on onboarding already signed in.
  const supabase = await createClient()
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })

  if (signInError) {
    console.error('signup: session after create failed', signInError)
    return Response.json({
      ok: true,
      signedIn: false,
      emailVerificationPending: true,
      message: 'Account created. Sign in to continue.',
    }, { status: 201 })
  }

  return Response.json({
    ok: true,
    signedIn: true,
    emailVerificationPending: true,
  }, { status: 201 })
}
