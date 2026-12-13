'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { href: '/dashboard', icon: '🏠', label: 'Home' },
  { href: '/learn', icon: '📚', label: 'Learn' },
  { href: '/qbank', icon: '🎯', label: 'Drill' },
  { href: '/flashcards', icon: '🃏', label: 'Cards' },
  { href: '/tutor', icon: '🧠', label: 'Tutor' },
]

export default function BottomNav({ onMore }) {
  const pathname = usePathname()
  const isActive = href => (href === '/dashboard' ? pathname === href : pathname.startsWith(href))

  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {TABS.map(tab => (
        <Link
          key={tab.href}
          href={tab.href}
          className={`bottom-nav-item${isActive(tab.href) ? ' active' : ''}`}
          aria-current={isActive(tab.href) ? 'page' : undefined}
        >
          <span className="bottom-nav-icon" aria-hidden="true">{tab.icon}</span>
          <span>{tab.label}</span>
        </Link>
      ))}
      <button type="button" className="bottom-nav-item" onClick={onMore} aria-label="More navigation options">
        <span className="bottom-nav-icon" aria-hidden="true">☰</span>
        <span>More</span>
      </button>
    </nav>
  )
}
