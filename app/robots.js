const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://med-x-ai-eight.vercel.app'

export default function robots() {
  return {
    rules: [{ userAgent: '*', allow: ['/', '/pricing', '/privacy', '/terms', '/support'], disallow: ['/api/', '/dashboard', '/profile', '/upload', '/account-deletion'] }],
    sitemap: `${SITE}/sitemap.xml`,
  }
}
