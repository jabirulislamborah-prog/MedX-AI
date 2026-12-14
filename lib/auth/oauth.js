// Pure rules for the sign-in callback, kept here so they can be tested.

// Only same-site paths. `${origin}@evil.example` would leave the site.
export function safeNext(next) {
  return typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/dashboard'
}

// Password signup confirms the address without proving it, so anyone can make
// an account on someone else's email. Supabase links a later Google or Apple
// sign-in into that account. The first such sign-in must lock the old password
// out unless the address was proven by an emailed link.
export function mustResetPassword(user) {
  const providers = (user?.identities || []).map((identity) => identity.provider)
  return providers.includes('email')
    && providers.some((provider) => provider !== 'email')
    && !user?.app_metadata?.email_proven
}
