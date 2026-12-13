/**
 * Posthog Analytics Integration
 * Track user events for product analytics
 */

let _posthog = null

// Initialize Posthog - call once on client mount
export function initPosthog() {
  if (typeof window === 'undefined') return null
  if (_posthog) return _posthog

  const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY
  if (!apiKey || apiKey === 'phc_example') {
    console.log('[Analytics] PostHog key not configured — skipping init')
    return null
  }

  try {
    const posthog = require('posthog-js').default
    posthog.init(apiKey, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://app.posthog.com',
      capture_pageview: false, // we track manually
      capture_exceptions: true,
      autocapture: false,
      loaded: (ph) => {
        _posthog = ph
      }
    })
    _posthog = posthog
    window._posthog = posthog
    return posthog
  } catch (e) {
    console.log('[Analytics] PostHog init failed:', e.message)
    return null
  }
}

// Track custom events (safe to call even if not initialised)
export function trackEvent(eventName, properties = {}) {
  try {
    const ph = _posthog || (typeof window !== 'undefined' && window._posthog)
    if (ph) ph.capture(eventName, properties)
  } catch (e) {}
}

// User identification
export function identifyUser(userId, traits = {}) {
  try {
    const ph = _posthog || (typeof window !== 'undefined' && window._posthog)
    if (ph) ph.identify(userId, traits)
  } catch (e) {}
}

// Common event tracking functions
export const Analytics = {
  // Auth events
  signUp: (userId) => trackEvent('User Signed Up', { userId }),
  login: (userId) => trackEvent('User Logged In', { userId }),
  logout: () => trackEvent('User Logged Out'),

  // Study events
  startQBank: (source, exam) => trackEvent('Started QBank', { source, exam }),
  completeQBank: (score, total, source) => trackEvent('Completed QBank', { score, total, source }),
  startFlashcards: (source) => trackEvent('Started Flashcards', { source }),
  completeFlashcards: (count) => trackEvent('Completed Flashcards', { count }),

  // Upload events
  uploadFile: (fileType, fileSize) => trackEvent('Uploaded File', { fileType, fileSize }),
  processDocument: (success) => trackEvent('Processed Document', { success }),

  // AI Tutor events
  startChat: () => trackEvent('Started AI Chat'),
  sendMessage: () => trackEvent('Sent Chat Message'),

  // Gamification events
  earnXP: (amount, source) => trackEvent('Earned XP', { amount, source }),
  levelUp: (newLevel) => trackEvent('Leveled Up', { newLevel }),
  streakContinue: (days) => trackEvent('Streak Continued', { days }),

  // UI events
  clickButton: (buttonName) => trackEvent('Button Clicked', { button: buttonName }),
  pageView: (page) => trackEvent('Page View', { page }),
}

export default Analytics
