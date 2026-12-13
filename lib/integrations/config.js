const integrationConfig = {
  Sentry: {
    dsn: 'https://examplePublicKey@o0.ingest.sentry.io/0',
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
  },
  Posthog: {
    apiKey: 'phc_your_api_key',
    apiHost: 'https://app.posthog.com',
  },
  Resend: {
    domain: 'meddrill.com',
    fromEmail: 'noreply@meddrill.com',
  },
}

export default integrationConfig
