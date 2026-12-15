import Sidebar from '@/components/layout/Sidebar'

// Placeholder blocks in the shape of the page that is loading.
export default function PageSkeleton({ blocks = [56, 110, 180, 180], label = 'Loading' }) {
  return (
    <div style={{ display: 'flex' }}>
      <Sidebar />
      <main className="main-content" aria-busy="true" aria-label={label} style={{ padding: 24, paddingTop: 76, minHeight: '100dvh' }}>
        <div style={{ maxWidth: 720, margin: '0 auto' }}>
          {blocks.map((height, i) => <div key={i} className="skeleton" style={{ height, marginBottom: 16 }} />)}
        </div>
      </main>
    </div>
  )
}
