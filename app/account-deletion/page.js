import Link from 'next/link'

export const metadata = {
  title: 'Delete your account | MedDrill',
  description: 'How to delete your MedDrill account and the data associated with it.',
}

const paragraph = { color: '#CBD5E1', marginTop: 12, lineHeight: 1.75 }

export default function AccountDeletionPage() {
  return (
    <main style={{ minHeight: '100dvh', background: '#0F172A', color: '#F8FAFC', padding: '64px 24px' }}>
      <article style={{ maxWidth: 720, margin: '0 auto' }}>
        <Link href="/" style={{ color: '#60A5FA' }}>← MedDrill home</Link>
        <h1 style={{ fontSize: '2.4rem', marginTop: 28 }}>Delete your account</h1>

        <p style={paragraph}>
          You can permanently delete your MedDrill account and its study data from inside the app.
        </p>

        <h2 style={{ fontSize: '1.25rem', marginTop: 32 }}>In the app</h2>
        <ol style={{ ...paragraph, paddingLeft: 22 }}>
          <li>Open <strong>Profile</strong>.</li>
          <li>Scroll to the bottom and choose <strong>Delete account</strong>.</li>
          <li>Type <strong>DELETE</strong> to confirm.</li>
        </ol>

        <h2 style={{ fontSize: '1.25rem', marginTop: 32 }}>What is deleted</h2>
        <p style={paragraph}>
          Your account record, name and email, uploaded study files, generated lessons, flashcards, question-bank attempts,
          study progress, streak and XP data, battle records, and any saved preferences associated with your account.
        </p>

        <h2 style={{ fontSize: '1.25rem', marginTop: 32 }}>What is kept</h2>
        <p style={paragraph}>
          Aggregated or de-identified service logs may be retained for security and legal obligations for a limited period.
          No identifiable study content is kept after deletion. Some records held independently by our authentication,
          database, file-storage, analytics, and AI providers may follow their own retention schedules.
        </p>

        <h2 style={{ fontSize: '1.25rem', marginTop: 32 }}>If you cannot sign in</h2>
        <p style={paragraph}>
          Use the <Link href="/support" style={{ color: '#60A5FA' }}>Support page</Link> to request deletion.
          Do not include passwords, payment-card details, or patient information in your request.
        </p>

        <p style={{ ...paragraph, marginTop: 32, color: '#94A3B8', fontSize: '0.9rem' }}>
          This page is provided for app-store data-deletion requirements. See the <Link href="/privacy" style={{ color: '#60A5FA' }}>privacy notice</Link> for details.
        </p>
      </article>
    </main>
  )
}
