'use client'
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

let initialized = false

export default function AnalyticsProvider({ children }) {
  const pathname = usePathname()

  // Initialise PostHog and identify the logged-in user
  useEffect(() => {
    if (initialized || typeof window === 'undefined') return
    initialized = true

    async function init() {
      try {
        const { initPosthog, identifyUser } = await import('@/lib/integrations/posthog')
        const ph = initPosthog()
        if (!ph) return // key not configured

        // Identify user via Supabase client
        try {
          const { createClient } = await import('@/lib/supabase/client')
          const supabase = createClient()
          const { data: { user } } = await supabase.auth.getUser()
          if (user) {
            identifyUser(user.id, {
              email: user.email,
              plan: user.user_metadata?.plan || 'free',
            })
          }
        } catch (e) {
          // Supabase call failed — non-critical
        }
      } catch (e) {
        // Analytics not configured — silent fail
      }
    }

    init()
  }, [])

  // Track page views on route changes
  useEffect(() => {
    if (!pathname || typeof window === 'undefined') return
    import('@/lib/integrations/posthog')
      .then(({ trackEvent }) => trackEvent('Page View', { page: pathname }))
      .catch(() => {})
  }, [pathname])

  return children
}
