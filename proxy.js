import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'

export async function proxy(request) {
  const pathname = request.nextUrl.pathname

  // Start with a passthrough response — we will mutate cookies onto this
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          // Write to the incoming request object so server components can read them
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          // Also write to the outgoing response so the browser gets the cookies
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANT: Do NOT run any code between createServerClient and
  // auth.getUser(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Public paths — no auth required
  const publicPaths = [
    '/login',
    '/signup',
    '/',
    '/onboarding',
    '/auth/callback',
    '/api/auth',
    '/api/health',
    '/api/fmge/exam-date',
    '/robots.txt',
    '/sitemap.xml',
    '/api/paypal',
    '/api/razorpay',
    '/pricing',
    '/forgot-password',
    '/reset-password',
    '/account-deletion',
    '/manifest.webmanifest',
    '/sw.js',
    '/offline.html',
    '/icons',
    '/api/account/delete',
    '/privacy',
    '/terms',
    '/support',
  ]

  const isPublic = publicPaths.some(
    (path) => pathname === path || pathname.startsWith(path + '/')
  )

  // Redirect unauthenticated users to login
  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    // Pass the original URL as ?next= so we can redirect back after login
    url.searchParams.set('next', pathname)
    const redirectResponse = NextResponse.redirect(url)
    // Forward any Supabase session cookies onto the redirect response
    supabaseResponse.cookies.getAll().forEach(({ name, value }) => {
      redirectResponse.cookies.set(name, value)
    })
    return redirectResponse
  }

  // Redirect authenticated users away from auth pages
  if (user && (pathname === '/login' || pathname === '/signup')) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    const redirectResponse = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach(({ name, value }) => {
      redirectResponse.cookies.set(name, value)
    })
    return redirectResponse
  }

  // IMPORTANT: Return the original supabaseResponse (not a new NextResponse)
  // so that session cookies are properly forwarded to server components.
  return supabaseResponse
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico
     * - public images
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
