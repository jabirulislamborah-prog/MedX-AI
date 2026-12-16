const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://med-x-ai-eight.vercel.app'

export default function sitemap() {
  return ['', '/pricing', '/signup', '/login', '/privacy', '/terms', '/support'].map((path) => ({
    url: `${SITE}${path}`,
    changeFrequency: 'weekly',
  }))
}
