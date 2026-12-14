'use client'
import { BookOpen as IconBookOpen, Brain as IconBrain, House as IconHouse, Layers as IconLayers, Menu as IconMenu, Target as IconTarget } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { href: '/dashboard', icon: IconHouse, label: 'Home' },
  { href: '/learn', icon: IconBookOpen, label: 'Learn' },
  { href: '/qbank', icon: IconTarget, label: 'Drill' },
  { href: '/flashcards', icon: IconLayers, label: 'Cards' },
  { href: '/tutor', icon: IconBrain, label: 'Tutor' },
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
          <span className="bottom-nav-icon" aria-hidden="true"><tab.icon size={20} strokeWidth={isActive(tab.href) ? 2.75 : 2} fill={isActive(tab.href) ? 'currentColor' : 'none'} fillOpacity={0.25} /></span>
          <span>{tab.label}</span>
        </Link>
      ))}
      <button type="button" className="bottom-nav-item" onClick={onMore} aria-label="More navigation options">
        <span className="bottom-nav-icon" aria-hidden="true"><IconMenu size="1em" aria-hidden="true" /></span>
        <span>More</span>
      </button>
    </nav>
  )
}
