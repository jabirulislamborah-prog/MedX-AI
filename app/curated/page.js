'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import Sidebar from '@/components/layout/Sidebar'

export default function CuratedLibraryPage() {
  const [assets, setAssets] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [catalog, setCatalog] = useState({ notes: [], questionBanks: [], published: false })
  const [selectedNote, setSelectedNote] = useState(null)
  const [notePage, setNotePage] = useState(null)
  const [noteLoading, setNoteLoading] = useState(false)

  const loadExtractedCatalog = useCallback(async () => {
    try {
      const response = await fetch('/api/curated-text?type=catalog', { cache: 'no-store' })
      const data = await response.json()
      if (response.ok) setCatalog(data)
    } catch {
      // The existing curated catalog remains available if local extracted content is unavailable.
    }
  }, [])

  const loadNotePage = useCallback(async (subject, page) => {
    setNoteLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ type: 'notes', subject, page: String(page) })
      const response = await fetch(`/api/curated-text?${params}`, { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not load this OCR page.')
      setSelectedNote(subject)
      setNotePage(data)
    } catch (loadError) {
      setError(loadError.message)
    } finally {
      setNoteLoading(false)
    }
  }, [])

  const loadAssets = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/curated-library', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not load the curated library.')
      setAssets(data.assets || [])
    } catch (loadError) {
      setError(loadError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAssets()
    loadExtractedCatalog()
  }, [loadAssets, loadExtractedCatalog])

  const fullNotes = catalog.notes.filter(note => note.kind === 'full')
  const rapidNotes = catalog.notes.filter(note => note.kind === 'rapid')
  const blockedCount = catalog.notes.filter(note => !note.opened).length
  const unreadableCount = catalog.notes.filter(note => note.opened && note.unresolved > 0).length

  // "held" is what OCR measured; "opened" is whether this source serves. They
  // differ only for sources opened despite the gate, and the count stays shown
  // either way, so the reason is visible rather than implied.
  const renderSourceGroup = (title, notes) => notes.length === 0 ? null : (
    <div style={{ marginBottom: 16 }}>
      <h3 style={{ fontSize: '0.92rem', margin: '0 0 8px', color: '#A29BCC', fontWeight: 600 }}>{title}</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {notes.map(note => {
          const reasons = []
          if (!note.opened) reasons.push(`${note.unresolved} page(s) could not be read by OCR and need visual review.`)
          else if (note.unresolved > 0) reasons.push(`${note.unresolved} page(s) could not be read, which is usually a diagram with no text. They stay marked in the reader.`)
          if (!catalog.published) reasons.push('Opens once the library is published.')
          return (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              key={note.subject}
              disabled={!note.opened || !catalog.published}
              title={reasons.join(' ') || undefined}
              onClick={() => loadNotePage(note.subject, 1)}
            >
              {note.subject} · {note.pages} pages
              {!note.opened && <span style={{ color: '#FDCB6E' }}> · held ({note.unresolved} unreadable)</span>}
              {note.opened && note.unresolved > 0 && <span style={{ color: '#FDCB6E' }}> · {note.unresolved} unreadable pages</span>}
            </button>
          )
        })}
      </div>
    </div>
  )

  return (
    <div style={{ display: 'flex' }}>
      <Sidebar />
      <main className="main-content" style={{ padding: 24, paddingTop: 72 }}>
        <div style={{ maxWidth: 1000, margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 24 }}>
            <div>
              <h1 style={{ marginBottom: 6 }}>Curated study library</h1>
              <p style={{ color: '#A29BCC', margin: 0 }}>Text transcriptions are organized by source page; OCR/image text is marked where manual review is needed.</p>
            </div>
            <Link href="/learn" className="btn btn-ghost btn-sm">My uploads</Link>
          </div>
          {catalog.notes.length > 0 && (
            <section className="card" style={{ padding: 20, marginBottom: 20 }}>
              <h2 style={{ fontSize: '1.2rem', marginTop: 0 }}>Text notes · OCR by page</h2>
              {!catalog.published && <p style={{ color: '#FDCB6E' }}>This text library is not published yet, so nothing opens.</p>}
              {catalog.published && blockedCount > 0 && <p style={{ color: '#FDCB6E' }}>{blockedCount} of {catalog.notes.length} sources are held: OCR could not read enough of their pages to trust the transcription.</p>}
              {catalog.published && unreadableCount > 0 && <p style={{ color: '#FDCB6E' }}>{unreadableCount} of {catalog.notes.length} sources contain pages OCR could not read. Those pages are marked in the reader and no text was guessed to fill them.</p>}
              {renderSourceGroup(`Full textbooks · ${fullNotes.length}`, fullNotes)}
              {renderSourceGroup(`Rapid revision · ${rapidNotes.length}`, rapidNotes)}
              {noteLoading && <p role="status" style={{ color: '#A29BCC' }}>Loading OCR text…</p>}
              {notePage && selectedNote && (
                <div style={{ marginTop: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={notePage.page <= 1 || noteLoading} onClick={() => loadNotePage(selectedNote, notePage.page - 1)}>← Previous</button>
                    <span style={{ color: '#A29BCC' }}>{selectedNote} · Page {notePage.page} of {notePage.totalPages}</span>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={notePage.page >= notePage.totalPages || noteLoading} onClick={() => loadNotePage(selectedNote, notePage.page + 1)}>Next →</button>
                  </div>
                  <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', font: 'inherit', lineHeight: 1.65, color: '#E0DFF8', padding: 16, borderRadius: 12, background: 'rgba(255,255,255,0.035)' }}>{notePage.text}</pre>
                </div>
              )}
            </section>
          )}
          {catalog.questionBanks.length > 0 && (
            <section className="card" style={{ padding: 20, marginBottom: 24 }}>
              <h2 style={{ fontSize: '1.2rem', marginTop: 0 }}>Extracted question banks</h2>
              {!catalog.published && <p style={{ color: '#FDCB6E' }}>Question sets open once the text library is published.</p>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {catalog.questionBanks.map(bank => (
                  <Link key={bank.subject} className="btn btn-ghost btn-sm" aria-disabled={!catalog.published} href={catalog.published ? `/qbank?source=curated&subject=${encodeURIComponent(bank.subject)}` : '#'} onClick={event => { if (!catalog.published) event.preventDefault() }}>
                    Practice {bank.subject} · {bank.questions} questions
                  </Link>
                ))}
              </div>
            </section>
          )}
          {loading && <p role="status" style={{ color: '#A29BCC' }}>Loading library…</p>}
          {error && (
            <div className="card" style={{ padding: 24 }}>
              <p role="alert" style={{ color: '#FCA5A5' }}>{error}</p>
              {error.includes('All-Access') && <p style={{ color: '#A29BCC' }}>Curated All-Access pricing and purchase are not available yet.</p>}
              <button type="button" className="btn btn-ghost" onClick={loadAssets}>Try again</button>
            </div>
          )}
          {!loading && !error && assets.length === 0 && catalog.notes.length === 0 && catalog.questionBanks.length === 0 && (
            <div className="card" style={{ padding: 24, color: '#A29BCC' }}>No materials are published yet.</div>
          )}
          {!loading && !error && assets.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 16 }}>
              {assets.map(asset => (
                <article className="card" key={asset.id} style={{ padding: 20 }}>
                  <span className="badge badge-primary">{asset.asset_type.replaceAll('_', ' ')}</span>
                  <h2 style={{ fontSize: '1.05rem', margin: '12px 0 6px' }}>{asset.title}</h2>
                  {asset.description && <p style={{ color: '#A29BCC', fontSize: '0.88rem' }}>{asset.description}</p>}
                  <p style={{ color: '#8B7CF6', fontSize: '0.8rem' }}>{[asset.exam, asset.subject, asset.year, asset.topic].filter(Boolean).join(' · ')}</p>
                  {asset.labels?.length > 0 && <p style={{ color: '#A29BCC', fontSize: '0.78rem' }}>{asset.labels.join(' · ')}</p>}
                  {asset.available === false && <p role="status" style={{ color: '#FCA5A5', fontSize: '0.82rem' }}>This file is temporarily unavailable.</p>}
                  {asset.url && <a className="btn btn-ghost btn-sm" href={asset.url} target="_blank" rel="noreferrer">Open reviewed material</a>}
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
