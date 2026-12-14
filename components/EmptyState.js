import Link from 'next/link'

// One friendly line and one next step. Pass `href` for a link, or `children`
// for a button that acts on the current page.
export default function EmptyState({ icon: Icon, line, href, action, children }) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: 28 }}>
      {Icon && <Icon size={32} aria-hidden="true" style={{ color: '#8B7CF6', marginBottom: 12 }} />}
      <p style={{ color: '#C4BEE8', marginBottom: 16 }}>{line}</p>
      {href ? <Link href={href} className="btn btn-primary">{action}</Link> : children}
    </div>
  )
}
