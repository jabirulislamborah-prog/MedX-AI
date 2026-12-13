import Link from 'next/link'

export const metadata = {
  title: 'Support | MedDrill',
  description: 'Get help with your MedDrill account or study tools.',
}

export default function SupportPage() {
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim()

  return (
    <main style={{ minHeight: '100dvh', background: '#0F172A', color: '#F8FAFC', padding: '64px 24px' }}>
      <article style={{ maxWidth: 680, margin: '0 auto' }}>
        <Link href="/" style={{ color: '#60A5FA' }}>← MedDrill home</Link>
        <h1 style={{ fontSize: '2.4rem', marginTop: 28 }}>Support</h1>
        <p style={{ color: '#CBD5E1', marginTop: 12, lineHeight: 1.75 }}>
          {supportEmail
            ? <>For account or study-tool help, email <a href={`mailto:${supportEmail}`} style={{ color: '#60A5FA' }}>{supportEmail}</a>. Please do not include passwords, payment-card details, or patient information in a support request.</>
            : 'A support email has not been configured for this deployment. The app is not ready to offer public support yet. Configure NEXT_PUBLIC_SUPPORT_EMAIL in the hosting environment before launch.'}
        </p>
        <p style={{ color: '#CBD5E1', marginTop: 20, lineHeight: 1.75 }}>
          MedDrill is for medical education only. Do not send patient records or identifiable health information through support.
        </p>
        <p style={{ color: '#CBD5E1', marginTop: 20 }}>
          <Link href="/privacy" style={{ color: '#60A5FA' }}>Privacy notice</Link> · <Link href="/terms" style={{ color: '#60A5FA' }}>Terms of use</Link>
        </p>
      </article>
    </main>
  )
}
