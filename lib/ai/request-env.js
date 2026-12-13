// Vercel Functions receive their OIDC token on the request, not in
// process.env. Keep the token scoped to the current call and let an explicit
// AI_GATEWAY_API_KEY take precedence inside buildProviders().
export function aiEnvForRequest(request) {
  const token = request?.headers?.get?.('x-vercel-oidc-token')
  if (!token) return process.env
  return { ...process.env, VERCEL_OIDC_TOKEN: token }
}
