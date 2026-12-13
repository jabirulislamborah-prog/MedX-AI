export function isNativePlatform() {
  if (typeof window === 'undefined') return false
  return window.Capacitor?.isNativePlatform?.() === true
}

export function appOrigin() {
  if (typeof window === 'undefined') return 'https://med-x-ai-eight.vercel.app'
  return window.location.origin
}
