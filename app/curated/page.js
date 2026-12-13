'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Sidebar from '@/components/layout/Sidebar'
import { buildReadingLocation, parseReadingLocation } from '@/lib/curated/reading-location'

export default function CuratedLibraryPage() {
  const [assets, setAssets] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [catalog, setCatalog] = useState({ notes: [], questionBanks: [], published: false })
  const [selectedNote, setSelectedNote] = useState(null)
  const [notePage, setNotePage] = useState(null)
  const [noteLoading, setNoteLoading] = useState(false)
  const [requiresPlan, setRequiresPlan] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResult, setSearchResult] = useState(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [contents, setContents] = useState({ entries: [], loading: false, error: '' })
  const [contentsOpen, setContentsOpen] = useState(false)

  const loadExtractedCatalog = useCallback(async () => {
    try {
      const response = await fetch('/api/curated-text?type=catalog', { cache: 'no-store' })
      const data = await response.json()
      if (response.ok) setCatalog(data)
    } catch {
      // The existing curated catalog remains available if local extracted content is unavailable.
    }
  }, [])

  const loadNotePage = useCallback(async (subject, page, { syncUrl = true, replace = false } = {}) => {
    setNoteLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ type: 'notes', subject, page: String(page) })
      const response = await fetch(`/api/curated-text?${params}`, { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not load this OCR page.')
      setSelectedNote(subject)
      setNotePage(data)
      if (syncUrl) {
        window.history[replace ? 'replaceState' : 'pushState']({}, '', buildReadingLocation(subject, page))
      }
      // Fire and forget: a saved position must never hold up reading, and the
      // route keeps it tied to the session user.
      fetch('/api/curated-text/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, page }),
        keepalive: true,
      }).catch(() => {})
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
    let cancelled = false
    ;(async () => {
      // The curated routes refuse free accounts with a 403. Check the plan
      // first so the gate is stated once, instead of logging failed requests
      // on a page the account cannot open.
      let allAccess = true
      try {
        const response = await fetch('/api/profile', { cache: 'no-store' })
        if (response.ok) {
          const data = await response.json()
          const plan = data?.profile?.plan
          if (plan && !['pro', 'annual', 'all_access'].includes(plan)) {
            if (!cancelled) {
              setRequiresPlan(true)
              setLoading(false)
            }
            return
          }
          allAccess = plan === 'all_access'
        }
      } catch {
        // Fall through to the library requests, which surface real failures.
      }
      if (cancelled) return
      loadExtractedCatalog()
      // Reviewed assets are the narrower All-Access surface; pro and annual
      // plans can still read the text catalog without requesting this route.
      if (allAccess) loadAssets()
      else setLoading(false)
    })()
    return () => { cancelled = true }
  }, [loadAssets, loadExtractedCatalog])

  // Contents belong to the source, so they are fetched when the source changes
  // rather than on every page turn.
  useEffect(() => {
    if (!selectedNote) return
    let cancelled = false
    setContents({ entries: [], loading: true, error: '' })
    ;(async () => {
      try {
        const response = await fetch(`/api/curated-text?type=contents&subject=${encodeURIComponent(selectedNote)}`, { cache: 'no-store' })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load the contents.')
        if (!cancelled) setContents({ entries: data.entries || [], loading: false, error: '' })
      } catch (failure) {
        if (!cancelled) setContents({ entries: [], loading: false, error: failure.message })
      }
    })()
    return () => { cancelled = true }
  }, [selectedNote])

  // A link wins over the stored position, so a shared page opens as shared. It
  // is not rewritten here: the address already says what is being read.
  const resumeAttempted = useRef(false)
  useEffect(() => {
    if (resumeAttempted.current) return
    const fromUrl = parseReadingLocation(window.location.search)
    if (!fromUrl) return
    resumeAttempted.current = true
    loadNotePage(fromUrl.subject, fromUrl.page, { syncUrl: false })
  }, [loadNotePage])

  // With no link, resume the last page this user was on, once, after the
  // catalog is known. A source that has since been held is not reopened; the
  // gate stays the gate. The address is replaced so a refresh keeps the page.
  useEffect(() => {
    if (resumeAttempted.current || catalog.notes.length === 0) return
    resumeAttempted.current = true
    let cancelled = false
    ;(async () => {
      try {
        const response = await fetch('/api/curated-text/progress', { cache: 'no-store' })
        if (!response.ok) return
        const data = await response.json()
        const saved = data.progress
        if (cancelled || !saved) return
        const note = catalog.notes.find(item => item.subject === saved.subject)
        if (!note || (note.held && !note.releasedReason)) return
        const page = Math.min(Math.max(1, Number(saved.page) || 1), note.pages)
        await loadNotePage(saved.subject, page, { replace: true })
      } catch {
        // Resume is a convenience; the library still loads without it.
      }
    })()
    return () => { cancelled = true }
  }, [catalog, loadNotePage])

  // Back and forward follow the address, including leaving the reader.
  useEffect(() => {
    const onPopState = () => {
      const fromUrl = parseReadingLocation(window.location.search)
      if (fromUrl) {
        loadNotePage(fromUrl.subject, fromUrl.page, { syncUrl: false })
        return
      }
      setSelectedNote(null)
      setNotePage(null)
      setNoteLoading(false)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [loadNotePage])

  const runSearch = useCallback(async event => {
    event.preventDefault()
    const query = searchQuery.trim()
    if (query.length < 3) return
    setSearching(true)
    setSearchError('')
    setSearchResult(null)
    try {
      const response = await fetch(`/api/curated-text?type=search&q=${encodeURIComponent(query)}`, { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not search the library.')
      setSearchResult(data)
    } catch (failure) {
      setSearchError(failure.message)
    } finally {
      setSearching(false)
    }
  }, [searchQuery])

  const fullNotes = catalog.notes.filter(note => note.kind === 'full')
  const rapidNotes = catalog.notes.filter(note => note.kind === 'rapid')
  const releasedNotes = catalog.notes.filter(note => note.held && note.releasedReason)
  const heldNotes = catalog.notes.filter(note => note.held && !note.releasedReason)
  const partialNotes = catalog.notes.filter(note => !note.held && note.unresolved > 0)
  const percentOf = note => ((note.unresolved / note.pages) * 100).toFixed(1)

  // Where this page's words came from, and a way to walk the pages where none
  // were recovered instead of meeting them by chance.
  const markedPages = notePage?.unreadablePages || []
  const markedAt = notePage ? markedPages.indexOf(notePage.page) : -1
  const previousMarked = notePage ? [...markedPages].reverse().find(page => page < notePage.page) : undefined
  const nextMarked = notePage ? markedPages.find(page => page > notePage.page) : undefined
  const provenanceNote = {
    native: { label: 'Text from the PDF', colour: '#86EFAC', hint: 'This page came from the PDF text layer, so the words and spacing are the publisher\u2019s rather than OCR output.' },
    ocr: { label: 'OCR text', colour: '#FDCB6E', hint: 'This page was read by OCR from a scan. Expect the occasional misread word.' },
    unreadable: { label: 'No text recovered', colour: '#FCA5A5', hint: 'OCR could not read this page. It is usually a diagram or plate, and no text was guessed to fill it.' },
    unknown: { label: 'Provenance unavailable', colour: '#A29BCC', hint: 'No provenance record exists for this page.' },
  }[notePage?.provenance || 'unknown']

  // A source is held when OCR could not read enough of it. It is named here
  // with its count and ratio, so the reason is stated rather than implied, and
  // nothing is served past the gate without the owner deciding to. A released
  // source serves but keeps both its count and the reason it was opened.
  const renderSourceGroup = (title, notes) => notes.length === 0 ? null : (
    <div style={{ marginBottom: 16 }}>
      <h3 style={{ fontSize: '0.92rem', margin: '0 0 8px', color: '#A29BCC', fontWeight: 600 }}>{title}</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {notes.map(note => {
          const reasons = []
          if (note.held && note.releasedReason) reasons.push(`Opened by your decision: ${note.unresolved} of ${note.pages} pages (${percentOf(note)}%) could not be read and stay marked in the reader. ${note.releasedReason}`)
          else if (note.held) reasons.push(`Held: ${note.unresolved} of ${note.pages} pages (${percentOf(note)}%) could not be read by OCR and need visual review.`)
          else if (note.unresolved > 0) reasons.push(`${note.unresolved} of ${note.pages} pages could not be read, usually a diagram with no text. Those pages stay marked in the reader.`)
          if (!catalog.published) reasons.push('Opens once the library is published.')
          return (
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-wrap"
              key={note.subject}
              disabled={(note.held && !note.releasedReason) || !catalog.published}
              title={reasons.join(' ') || undefined}
              onClick={() => loadNotePage(note.subject, 1)}
            >
              {note.subject} · {note.pages} pages
              {note.held && !note.releasedReason && <span style={{ color: '#FDCB6E' }}> · held ({note.unresolved} of {note.pages} pages, {percentOf(note)}%)</span>}
              {note.held && note.releasedReason && <span style={{ color: '#FDCB6E' }}> · {note.unresolved} of {note.pages} pages unreadable ({percentOf(note)}%) · opened by your decision</span>}
              {!note.held && note.unresolved > 0 && <span style={{ color: '#A29BCC' }}> · {note.unresolved} unreadable page{note.unresolved === 1 ? '' : 's'}</span>}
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
              <form onSubmit={runSearch} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <input
                  className="input"
                  style={{ flex: '1 1 240px' }}
                  value={searchQuery}
                  onChange={event => setSearchQuery(event.target.value)}
                  placeholder="Search every source by phrase"
                  aria-label="Search the curated library"
                  disabled={!catalog.published || searching}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={!catalog.published || searching || searchQuery.trim().length < 3}>
                  {searching ? 'Searching…' : 'Search'}
                </button>
              </form>
              {searchError && <p role="alert" style={{ color: '#FCA5A5', fontSize: '0.85rem' }}>{searchError}</p>}
              {searchResult && (
                <div style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: 12, marginBottom: 14 }}>
                  <p style={{ margin: '0 0 8px', color: '#A29BCC', fontSize: '0.85rem' }}>
                    {searchResult.matched === 0
                      ? `No page matches “${searchResult.query}”.`
                      : `${searchResult.matched} page${searchResult.matched === 1 ? '' : 's'} in ${searchResult.sources} source${searchResult.sources === 1 ? '' : 's'} match “${searchResult.query}”.`}
                    {searchResult.heldExcluded.length > 0 && ` ${searchResult.heldExcluded.length} held source${searchResult.heldExcluded.length === 1 ? ' is' : 's are'} not searched.`}
                  </p>
                  {searchResult.results.length > 0 && (
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                      {searchResult.results.map(hit => (
                        <li key={`${hit.subject}:${hit.page}`}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm btn-wrap"
                            style={{ display: 'block', width: '100%', textAlign: 'left' }}
                            onClick={() => loadNotePage(hit.subject, hit.page)}
                          >
                            <strong>{hit.subject} · page {hit.page}</strong>
                            <span style={{ display: 'block', color: '#A29BCC', fontSize: '0.82rem', marginTop: 2 }}>{hit.snippet}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {searchResult.matched > searchResult.results.length && (
                    <p style={{ margin: '8px 0 0', color: '#A29BCC', fontSize: '0.8rem' }}>Showing the first {searchResult.results.length} pages.</p>
                  )}
                </div>
              )}
              {catalog.published && heldNotes.length > 0 && (
                <div style={{ border: '1px solid rgba(253,203,110,0.35)', borderRadius: 10, padding: 12, marginBottom: 12 }}>
                  <strong style={{ color: '#FDCB6E', display: 'block', marginBottom: 6 }}>
                    {heldNotes.length} of {catalog.notes.length} sources are held
                  </strong>
                  <ul style={{ margin: 0, paddingLeft: 18, color: '#A29BCC', fontSize: '0.85rem', lineHeight: 1.6 }}>
                    {heldNotes.map(note => (
                      <li key={note.subject}>
                        <strong style={{ color: '#F5F3FF' }}>{note.subject}</strong> — {note.unresolved} of {note.pages} pages unreadable ({percentOf(note)}%), above the 2% gate. Opening it is your call.
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {catalog.published && releasedNotes.map(note => (
                <p key={note.subject} style={{ color: '#A29BCC', fontSize: '0.85rem' }}>
                  <strong style={{ color: '#F5F3FF' }}>{note.subject}</strong> is opened despite the gate: {note.unresolved} of {note.pages} pages unreadable ({percentOf(note)}%). {note.releasedReason}
                </p>
              ))}
              {catalog.published && partialNotes.length > 0 && <p style={{ color: '#A29BCC' }}>{partialNotes.length} more sources contain a few unreadable pages. They stay marked in the reader and no text was guessed to fill them.</p>}
              {renderSourceGroup(`Full textbooks · ${fullNotes.length}`, fullNotes)}
              {renderSourceGroup(`Rapid revision · ${rapidNotes.length}`, rapidNotes)}
              {noteLoading && <p role="status" style={{ color: '#A29BCC' }}>Loading OCR text…</p>}
              {notePage && selectedNote && (
                <div style={{ marginTop: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <button type="button" className="btn btn-ghost btn-sm" aria-expanded={contentsOpen} onClick={() => setContentsOpen(open => !open)}>
                      {contentsOpen ? 'Hide contents' : `Contents${contents.entries.length > 0 ? ` · ${contents.entries.length}` : ''}`}
                    </button>
                    <span style={{ color: '#A29BCC', fontSize: '0.78rem' }}>Derived from page headings, not an official syllabus.</span>
                  </div>
                  {contentsOpen && (
                    <div style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: 12, marginBottom: 12, maxHeight: 280, overflowY: 'auto' }}>
                      {contents.loading && <p role="status" style={{ color: '#A29BCC', margin: 0 }}>Reading headings…</p>}
                      {contents.error && <p role="alert" style={{ color: '#FCA5A5', margin: 0 }}>{contents.error}</p>}
                      {!contents.loading && !contents.error && contents.entries.length === 0 && (
                        <p style={{ color: '#A29BCC', margin: 0 }}>No headings were detected in this source. Previous and Next still page through it.</p>
                      )}
                      {contents.entries.length > 0 && (
                        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
                          {contents.entries.map(entry => (
                            <li key={`${entry.page}:${entry.title}`}>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm btn-wrap"
                                style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 12, textAlign: 'left' }}
                                onClick={() => loadNotePage(selectedNote, entry.page)}
                              >
                                <span>{entry.title}</span>
                                <span style={{ color: '#A29BCC', flexShrink: 0 }}>page {entry.page}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={notePage.page <= 1 || noteLoading} onClick={() => loadNotePage(selectedNote, notePage.page - 1)}>← Previous</button>
                    <span style={{ color: '#A29BCC' }}>{selectedNote} · Page {notePage.page} of {notePage.totalPages}</span>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={notePage.page >= notePage.totalPages || noteLoading} onClick={() => loadNotePage(selectedNote, notePage.page + 1)}>Next →</button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                    <span title={provenanceNote.hint} style={{ border: `1px solid ${provenanceNote.colour}55`, color: provenanceNote.colour, borderRadius: 999, padding: '2px 10px', fontSize: '0.78rem' }}>
                      {provenanceNote.label}
                    </span>
                    {markedPages.length > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ color: '#A29BCC', fontSize: '0.8rem' }}>
                          {markedAt >= 0
                            ? `Marked page ${markedAt + 1} of ${markedPages.length}`
                            : `${markedPages.length} unreadable page${markedPages.length === 1 ? '' : 's'} in this source`}
                        </span>
                        <button type="button" className="btn btn-ghost btn-sm" title="Previous page with no readable text" disabled={previousMarked === undefined || noteLoading} onClick={() => loadNotePage(selectedNote, previousMarked)}>← Marked</button>
                        <button type="button" className="btn btn-ghost btn-sm" title="Next page with no readable text" disabled={nextMarked === undefined || noteLoading} onClick={() => loadNotePage(selectedNote, nextMarked)}>Marked →</button>
                      </div>
                    )}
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
                  <Link key={bank.subject} className="btn btn-ghost btn-sm btn-wrap" aria-disabled={!catalog.published} href={catalog.published ? `/qbank?source=curated&subject=${encodeURIComponent(bank.subject)}` : '#'} onClick={event => { if (!catalog.published) event.preventDefault() }}>
                    Practice {bank.subject} · {bank.questions} questions
                  </Link>
                ))}
              </div>
            </section>
          )}
          {loading && <p role="status" style={{ color: '#A29BCC' }}>Loading library…</p>}
          {requiresPlan && (
            <div className="card" style={{ padding: 24 }}>
              <h2 style={{ fontSize: '1.15rem', marginTop: 0 }}>Curated All-Access required</h2>
              <p style={{ color: '#A29BCC', marginBottom: 0 }}>Curated All-Access is not enabled for this account. Pricing and purchase are not available yet.</p>
            </div>
          )}
          {error && (
            <div className="card" style={{ padding: 24 }}>
              <p role="alert" style={{ color: '#FCA5A5' }}>{error}</p>
              {error.includes('All-Access') && <p style={{ color: '#A29BCC' }}>Curated All-Access pricing and purchase are not available yet.</p>}
              <button type="button" className="btn btn-ghost" onClick={loadAssets}>Try again</button>
            </div>
          )}
          {!loading && !error && !requiresPlan && assets.length === 0 && catalog.notes.length === 0 && catalog.questionBanks.length === 0 && (
            <div className="card" style={{ padding: 24, color: '#A29BCC' }}>No materials are published yet.</div>
          )}
          {!loading && !error && assets.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(260px,100%),1fr))', gap: 16 }}>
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
