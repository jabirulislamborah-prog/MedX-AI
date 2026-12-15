import Link from 'next/link'

export const metadata = {
  title: 'Privacy | MedDrill',
  description: 'How MedDrill handles account, study, and uploaded educational content.',
}

const sectionStyle = { marginTop: 28 }
const paragraphStyle = { color: '#CBD5E1', marginTop: 10, lineHeight: 1.75 }

export default function PrivacyPage() {
  return (
    <main style={{ minHeight: '100dvh', background: '#0F172A', color: '#F8FAFC', padding: '64px 24px' }}>
      <article style={{ maxWidth: 780, margin: '0 auto' }}>
        <Link href="/" style={{ color: '#60A5FA' }}>← MedDrill home</Link>
        <h1 style={{ fontSize: '2.4rem', marginTop: 28 }}>Privacy notice</h1>
        <p style={paragraphStyle}>Last updated: December 14, 2026. This notice explains the information MedDrill processes when you use this medical-study application, including its iOS and Android apps.</p>

        <section style={sectionStyle}>
          <h2>Information you provide</h2>
          <p style={paragraphStyle}>We process your account details, study preferences, learning activity, messages you send to study tools, and files you upload. If you sign in with Google or another provider, we receive your name, email address and profile picture from it. Do not upload patient records, identifiable health information, or other confidential information.</p>
        </section>

        <section style={sectionStyle}>
          <h2>How information is used</h2>
          <p style={paragraphStyle}>We use account information to provide sign-in and account features. Study content and activity are used to deliver lessons, questions, flashcards, progress features, and requested AI assistance. We use authentication, database, file-storage, hosting, analytics, and AI service providers to operate the app. Information sent to a provider is handled under that provider&apos;s terms and privacy practices.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Uploaded materials and AI</h2>
          <p style={paragraphStyle}>When you upload educational material or request AI help, relevant content may be processed by our configured AI providers to generate study aids or answers. AI-generated medical education content may be inaccurate. Check it against trusted course materials. MedDrill is not for diagnosis or treatment and is not a substitute for professional medical advice.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Payments</h2>
          <p style={paragraphStyle}>Paid checkout is handled by the payment provider shown in the app when checkout is enabled. The provider processes payment information under its own privacy terms. MedDrill does not need your full card details to grant your plan.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Mobile apps and device permissions</h2>
          <p style={paragraphStyle}>The iOS and Android apps load the same MedDrill account and study workspace as the website. The apps do not request location, contacts, photos, or advertising identifiers. If you enable the optional daily reminder, the app asks for notification permission and schedules a local reminder on your device. If you enable app lock, the app asks your device to confirm Face ID, a fingerprint, or your passcode; biometric data never leaves your device. App-lock and reminder preferences are stored only on your device.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Retention and account deletion</h2>
          <p style={paragraphStyle}>We retain account and study data while needed to operate your account and meet legal or security obligations. You can permanently delete your account and its study data in the app from Profile → Delete account. You can also review the <Link href="/account-deletion" style={{ color: '#60A5FA' }}>account deletion page</Link> or request deletion through Support if you cannot sign in.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Security and your choices</h2>
          <p style={paragraphStyle}>We use account access controls and database policies to protect user data, but no online service can promise absolute security. Keep your login private, avoid uploading sensitive material, and contact support if you believe someone accessed your account.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Children and student accounts</h2>
          <p style={paragraphStyle}>MedDrill is intended for adult learners and is not designed for children under 13. If you believe a child provided personal information, contact support so we can review the request.</p>
        </section>

        <section style={sectionStyle}>
          <h2>Changes and contact</h2>
          <p style={paragraphStyle}>We may update this notice as the product changes. The effective date above will change with a revision. For privacy questions, use the Support page.</p>
        </section>

        <p style={{ ...paragraphStyle, marginTop: 36 }}><Link href="/support" style={{ color: '#60A5FA' }}>Contact support</Link> · <Link href="/terms" style={{ color: '#60A5FA' }}>Terms of use</Link></p>
      </article>
    </main>
  )
}
