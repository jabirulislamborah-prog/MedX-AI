import Link from 'next/link'

export const metadata = {
  title: 'Terms | MedDrill',
  description: 'Terms for using MedDrill, an educational study application.',
}

const sectionStyle = { marginTop: 28 }
const paragraphStyle = { color: '#CBD5E1', marginTop: 10, lineHeight: 1.75 }

export default function TermsPage() {
  return (
    <main style={{ minHeight: '100dvh', background: '#0F172A', color: '#F8FAFC', padding: '64px 24px' }}>
      <article style={{ maxWidth: 780, margin: '0 auto' }}>
        <Link href="/" style={{ color: '#60A5FA' }}>← MedDrill home</Link>
        <h1 style={{ fontSize: '2.4rem', marginTop: 28 }}>Terms of use</h1>
        <p style={paragraphStyle}>Last updated: October 28, 2026. By creating an account or using MedDrill, you agree to these terms. If you do not agree, do not use the service.</p>

        <section style={sectionStyle}>
          <h2>Educational use only</h2>
          <p style={paragraphStyle}>MedDrill provides study tools for learners. It does not provide medical care, diagnosis, or treatment, and it is not a substitute for instructors, textbooks, clinical supervision, or professional judgment. Never rely on the service for patient care. Do not upload patient records, identifiable health information, or confidential material.</p>
        </section>

        <section style={sectionStyle}>
          <h2>AI-generated material</h2>
          <p style={paragraphStyle}>AI-generated questions, explanations, summaries, and tutor responses can be incomplete, misleading, or wrong. Check answers against authoritative sources and your course materials. You remain responsible for how you use generated content.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Your account and content</h2>
          <p style={paragraphStyle}>You are responsible for keeping your account credentials secure and for ensuring you have the right to upload or process material. You retain rights to your content. You give MedDrill permission to process it only as needed to provide and secure the features you request.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Acceptable use</h2>
          <p style={paragraphStyle}>Do not misuse the service, interfere with its security, access another user&apos;s data, upload unlawful or harmful material, or use MedDrill in a way that violates another person&apos;s rights or applicable law. We may restrict access where reasonably needed to protect users or the service.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Plans, payments, and refunds</h2>
          <p style={paragraphStyle}>Free and paid features may differ. The price and billing period displayed at checkout apply to that purchase. Payment processing is handled by the provider shown in checkout. Any refund request will be reviewed under the applicable law and the refund terms displayed at purchase; marketing copy on the site is not a substitute for a confirmed refund procedure. Do not publish or sell paid plans until plan prices, currency, renewal, cancellation, and refund handling are confirmed.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Availability and changes</h2>
          <p style={paragraphStyle}>Features may change as we maintain the service. We may suspend access to address abuse, security issues, or operational needs. We will update these terms when material changes require it.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Contact</h2>
          <p style={paragraphStyle}>Questions or account requests can be sent through the Support page. A staffed support address and account-deletion process still need to be confirmed before public launch.</p>
        </section>

        <p style={{ ...paragraphStyle, marginTop: 36 }}><Link href="/support" style={{ color: '#60A5FA' }}>Contact support</Link> · <Link href="/privacy" style={{ color: '#60A5FA' }}>Privacy notice</Link></p>
      </article>
    </main>
  )
}
