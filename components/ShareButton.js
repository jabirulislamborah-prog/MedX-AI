'use client'
import { shareContent } from '@/lib/native/share'

export default function ShareButton({ title, text, url, className = 'btn btn-ghost btn-sm', children = '📤 Share' }) {
  return (
    <button type="button" className={className} onClick={() => shareContent({ title, text, url })}>
      {children}
    </button>
  )
}
