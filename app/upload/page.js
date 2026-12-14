'use client'
import { Circle as IconCircle } from 'lucide-react'
import EmptyState from '@/components/EmptyState'
import { Brain as IconBrain, ChartColumn as IconChartColumn, Check as IconCheck, CircleCheck as IconCircleCheck, CircleHelp as IconCircleHelp, CircleX as IconCircleX, CloudUpload as IconCloudUpload, File as IconFile, FileText as IconFileText, Folder as IconFolder, Layers as IconLayers, LoaderCircle as IconLoaderCircle, TrendingUp as IconTrendingUp, Upload as IconUpload, X as IconX, Zap as IconZap } from 'lucide-react'
import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Sidebar from '@/components/layout/Sidebar'
import { NotificationToast } from '@/components/Celebration'
import { QUESTION_CSV_TEMPLATE } from '@/lib/study/csv-question-import.mjs'
import { isNativePlatform } from '@/lib/native/platform'
import { pickStudyFiles } from '@/lib/native/files'

const CSV_MIME_TYPES = new Set(['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain', 'application/octet-stream'])

const ACCEPTED = {
  'application/pdf': { icon: IconFile, label: 'PDF', color: '#FF6B6B' },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': { icon: IconChartColumn, label: 'PPTX', color: '#FF6B35' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { icon: IconFileText, label: 'DOCX', color: '#3B82F6' },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { icon: IconTrendingUp, label: 'XLSX', color: '#00D2A0' },
  'text/plain': { icon: IconFileText, label: 'TXT', color: '#A29BCC' },
  'text/csv': { icon: IconChartColumn, label: 'CSV', color: '#F59E0B' },
}

function acceptedMimeType(file) {
  const mime = (file.type || '').split(';', 1)[0].trim().toLowerCase()
  if (file.name.toLowerCase().endsWith('.csv')) {
    return (!mime || CSV_MIME_TYPES.has(mime)) ? 'text/csv' : ''
  }
  const extension = file.name.split('.').pop()?.toLowerCase()
  const inferredMime = ({
    pdf: 'application/pdf',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    txt: 'text/plain',
  })[extension] || ''
  const genericMimeTypes = new Set(['application/octet-stream', 'binary/octet-stream'])
  if (mime && !genericMimeTypes.has(mime)) return mime === inferredMime ? mime : ''
  return inferredMime
}

const AI_OUTPUTS = [
  { icon: IconFileText, label: 'Duolingo Drills', desc: 'Bite-sized lessons with gamified Q&A', color: '#6C5CE7' },
  { icon: IconCircleHelp, label: 'QBank Questions', desc: 'Board-style vignettes + explanations', color: '#3B82F6' },
  { icon: IconLayers, label: 'Flashcards (SRS)', desc: 'Spaced repetition — never forget', color: '#00D2A0' },
  { icon: IconBrain, label: 'AI Tutor Context', desc: 'Chat gets smarter with your material', color: '#A855F7' },
]

// Each step is a real stage of the request: bytes leaving the browser, the
// server working, then the server's confirmation.
const STEPS = ['Sending the file', 'Reading it and writing questions', 'Saved to your library']

function sendFile(endpoint, body, onSent, onDone) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', endpoint)
    request.upload.onprogress = (event) => { if (event.lengthComputable) onSent(event.loaded / event.total) }
    request.upload.onload = onDone
    request.onload = () => {
      let data = {}
      try { data = JSON.parse(request.responseText) } catch {}
      resolve({ ok: request.status >= 200 && request.status < 300, data })
    }
    request.onerror = () => reject(new Error("The upload didn't finish. Check your internet and try again."))
    request.send(body)
  })
}

export default function UploadPage() {
  const router = useRouter()
  const [files, setFiles] = useState([]) // [{file, id, status, progress, error}]
  const [subject, setSubject] = useState('')
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [currentStep, setCurrentStep] = useState(0)
  const [toast, setToast] = useState(null)
  const fileRef = useRef()
  let fileCounter = useRef(0)

  function getFileInfo(f) {
    const mime = acceptedMimeType(f)
    const info = ACCEPTED[mime]
    return {
      name: f.name,
      size: f.size,
      icon: info?.icon || IconFolder,
      label: info?.label || f.name.split('.').pop().toUpperCase(),
      color: info?.color || '#6B6490',
    }
  }

  function addFiles(newFiles) {
    const isAcceptedFile = file => Boolean(acceptedMimeType(file))
    const valid = Array.from(newFiles).filter(isAcceptedFile)
    const invalid = Array.from(newFiles).filter(file => !isAcceptedFile(file))
    if (invalid.length > 0) {
      setToast({ message: `${invalid.length} unsupported file(s) skipped`, type: 'streak' })
    }
    const newEntries = valid.map(f => ({
      id: ++fileCounter.current,
      file: f,
      info: getFileInfo(f),
      generated: null,
      status: 'queued', // queued | uploading | processing | done | error
      progress: 0,
      error: '',
    }))
    setFiles(prev => {
      const updated = [...prev, ...newEntries]
      if (updated.length > 10) {
        setToast({ message: 'Max 10 files at once. Excess files removed.', type: 'streak' })
        return updated.slice(0, 10)
      }
      return updated
    })
  }

  function handleDrop(e) {
    e.preventDefault(); setDragging(false)
    addFiles(e.dataTransfer.files)
  }

  function handleFileChange(e) {
    addFiles(e.target.files)
    e.target.value = ''
  }

  async function openFilePicker() {
    if (isNativePlatform()) {
      try {
        const picked = await pickStudyFiles()
        if (picked?.length) addFiles(picked)
      } catch {}
      return
    }
    fileRef.current?.click()
  }

  function removeFile(id) {
    setFiles(prev => prev.filter(f => f.id !== id))
  }

  async function handleUpload() {
    if (!files.length) return
    setUploading(true)
    setCurrentStep(1)

    let allDone = true
    let successCount = 0
    const pendingEntries = files.filter(entry => entry.status !== 'done')
    for (const entry of pendingEntries) {
      if (entry.status === 'done') continue

      setFiles(prev => prev.map(f => f.id === entry.id ? { ...f, status: 'uploading', progress: 0 } : f))
      setCurrentStep(1)

      const formData = new FormData()
      const mimeType = acceptedMimeType(entry.file)
      const uploadFile = entry.file.type.toLowerCase() === mimeType
        ? entry.file
        : new File([entry.file], entry.file.name, { type: mimeType })
      formData.append('file', uploadFile)
      formData.append('subject', subject || entry.file.name.replace(/\.[^.]+$/, ''))
      formData.append('title', entry.file.name.replace(/\.[^.]+$/, ''))

      try {
        const isCsv = entry.file.name.toLowerCase().endsWith('.csv')
        const endpoint = isCsv ? '/api/documents/import-questions' : '/api/documents/process'
        const res = await sendFile(endpoint, formData,
          (part) => setFiles(prev => prev.map(f => f.id === entry.id ? { ...f, progress: Math.round(part * 100) } : f)),
          () => { setFiles(prev => prev.map(f => f.id === entry.id ? { ...f, status: 'processing', progress: 100 } : f)); setCurrentStep(2) })
        const { data } = res

        if (!res.ok) throw new Error(data.details?.join(' ') || data.error || 'Upload failed')
        if (data.status !== 'ready' || !data.generated) throw new Error('The server did not confirm that study assets were created.')

        successCount += 1
        setFiles(prev => prev.map(f => f.id === entry.id ? { ...f, status: 'done', progress: 100, generated: data.generated } : f))
        setCurrentStep(3)
      } catch (err) {
        setFiles(prev => prev.map(f => f.id === entry.id ? { ...f, status: 'error', error: err.message } : f))
        allDone = false
      }
    }

    setFiles(prev => prev.map(f => f.status === 'uploading' || f.status === 'processing' ? { ...f, status: 'error', error: 'Processing did not finish. Retry this file.', progress: 0 } : f))

    setToast({ message: successCount ? `${successCount} file(s) added to your private library.` : 'No files were processed. Review the errors and try again.', type: successCount ? 'xp' : 'streak' })

    if (allDone && successCount > 0) {
      setTimeout(() => router.push('/learn'), 2500)
    } else if (successCount > 0) {
      setUploading(false)
    } else {
      setUploading(false)
    }
  }

  const queued = files.filter(f => f.status === 'queued').length
  const done = files.filter(f => f.status === 'done').length
  const errorCount = files.filter(f => f.status === 'error').length

  return (
    <div style={{display:'flex'}}>
      <Sidebar />
      <main className="main-content" style={{padding:'24px',paddingTop:'72px'}}>
        <div style={{maxWidth:720,margin:'0 auto'}}>
          <div style={{marginBottom:24}}>
            <h1 style={{fontSize:'1.7rem',fontFamily:"'Space Grotesk',sans-serif",fontWeight:800,letterSpacing:'-0.02em',marginBottom:6}}>
              <IconUpload size="1em" aria-hidden="true" /> Upload Study Material
            </h1>
            <p style={{color:'#A29BCC',fontSize:'0.88rem',lineHeight:1.5}}>
              Upload notes and PYQ exports to your private library. Free accounts can upload 5 files per month, AI-process 1 document and send 20 tutor messages. CSV imports count toward the upload limit but not the AI-processing limit.
            </p>
          </div>

          {/* File type chips */}
          <div style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:8,marginBottom:16}}>
            {Object.entries(ACCEPTED).map(([mime, info]) => (
              <div key={mime} style={{
                padding:'5px 10px',borderRadius:999,
                background:`${info.color}15`,border:`1px solid ${info.color}30`,
                fontSize:'0.72rem',fontWeight:700,color:info.color,display:'flex',alignItems:'center',gap:4
              }}><info.icon size="1em" aria-hidden="true" /> {info.label}</div>
            ))}
            <a
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(QUESTION_CSV_TEMPLATE)}`}
              download="meddrill-question-import-template.csv"
              style={{color:'#F59E0B',fontSize:'0.78rem',fontWeight:600,marginLeft:'auto'}}
            >Download CSV template</a>
          </div>

          <div className="card" style={{padding:24}}>

            {/* Drop zone */}
            <div
              className={`upload-zone${dragging ? ' drag-over' : ''}`}
              style={{marginBottom:16,padding: files.length ? '24px' : '40px 24px'}}
              onDragOver={e => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={openFilePicker}
            >
              <input ref={fileRef} type="file" accept=".pdf,.pptx,.docx,.xlsx,.txt,.csv" multiple style={{display:'none'}} onChange={handleFileChange} />
              <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:8}}>
                <div style={{fontSize:'2.5rem',animation: files.length ? 'none' : 'float 3s ease-in-out infinite'}}>
                  {files.length ? <IconFolder size="1em" aria-hidden="true" /> : <IconCloudUpload size="1em" aria-hidden="true" />}
                </div>
                <p style={{fontWeight:700,fontSize:'0.95rem'}}>
                  {files.length ? `${files.length} file${files.length > 1 ? 's' : ''} selected — tap to add more` : 'Drop files here or click to browse'}
                </p>
                <p style={{color:'#A29BCC',fontSize:'0.8rem'}}>
                  {files.length ? `${queued} queued · ${done} done · ${errorCount} failed` : 'Up to 10 files · PDF, DOCX, PPTX, XLSX, TXT, CSV'}
                </p>
              </div>
            </div>

            {/* File list */}
            {files.length > 0 && (
              <div style={{marginBottom:20,display:'flex',flexDirection:'column',gap:8}}>
                {files.map(entry => (
                  <div key={entry.id} style={{
                    display:'flex',alignItems:'center',gap:12,
                    padding:'12px 16px',borderRadius:12,
                    background: entry.status === 'done' ? 'rgba(0,210,160,0.08)' :
                               entry.status === 'error' ? 'rgba(255,107,107,0.08)' :
                               entry.status === 'uploading' || entry.status === 'processing' ? 'rgba(108,92,231,0.08)' :
                               'rgba(255,255,255,0.03)',
                    border:`1px solid ${entry.status === 'done' ? 'rgba(0,210,160,0.2)' :
                                entry.status === 'error' ? 'rgba(255,107,107,0.2)' :
                                entry.status === 'uploading' || entry.status === 'processing' ? 'rgba(108,92,231,0.2)' :
                                'rgba(255,255,255,0.06)'}`,
                  }}>
                    <div style={{
                      width:40,height:40,borderRadius:10,
                      background:`${entry.info.color}20`,border:`1.5px solid ${entry.info.color}40`,
                      display:'flex',alignItems:'center',justifyContent:'center',
                      fontSize:'1.4rem',flexShrink:0
                    }}>
                      <entry.info.icon size="1em" aria-hidden="true" />
                    </div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontWeight:600,fontSize:'0.88rem',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                        {entry.info.name}
                      </div>
                      <div style={{display:'flex',alignItems:'center',gap:8,marginTop:4}}>
                        {entry.status === 'queued' && <span style={{color:'#6B6490',fontSize:'0.72rem'}}>Waiting...</span>}
                        {entry.status === 'uploading' && <span style={{color:'#8B7CF6',fontSize:'0.72rem'}}>Uploading...</span>}
                        {entry.status === 'processing' && <span style={{color:'#FDCB6E',fontSize:'0.72rem'}}>AI processing...</span>}
                        {entry.status === 'done' && <span style={{color:'#00D2A0',fontSize:'0.72rem'}}><IconCheck size="1em" aria-hidden="true" /> Added · {entry.generated?.lessons || 0} lessons · {entry.generated?.questions || 0} questions · {entry.generated?.flashcards || 0} cards</span>}
                        {entry.status === 'error' && <span style={{color:'#FF6B6B',fontSize:'0.72rem'}}><IconX size="1em" aria-hidden="true" /> {entry.error || 'Failed'}</span>}
                        {entry.status !== 'done' && entry.status !== 'error' && entry.status !== 'queued' && (
                          <div className="progress-bar" style={{flex:1}}>
                            <div className="progress-fill" style={{width:`${entry.progress}%`}} />
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={{display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
                      {entry.status === 'done' && <span style={{fontSize:'1.2rem'}}><IconCircleCheck size="1em" aria-hidden="true" /></span>}
                      {entry.status === 'error' && <span style={{fontSize:'1.2rem'}}><IconCircleX size="1em" aria-hidden="true" /></span>}
                      {(entry.status === 'queued' && !uploading) && (
                        <button
                          onClick={(e) => { e.stopPropagation(); removeFile(entry.id) }}
                          style={{background:'transparent',border:'none',color:'#6B6490',cursor:'pointer',fontSize:'0.9rem',padding:4}}
                          title="Remove"
                        ><IconX size="1em" aria-hidden="true" /></button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Subject */}
            <div style={{marginBottom:16}}>
              <label className="input-label">Subject / Topic Name <span style={{color:'#6B6490'}}>(optional)</span></label>
              <input
                className="input"
                placeholder="e.g. Cardiovascular Pathology, USMLE Step 1..."
                value={subject}
                onChange={e => setSubject(e.target.value)}
                disabled={uploading}
              />
            </div>

            {/* Processing steps */}
            {uploading && (
              <div role="status" style={{marginBottom:16,padding:'14px 16px',borderRadius:12,background:'rgba(108,92,231,0.08)',border:'1px solid rgba(108,92,231,0.15)'}}>
                <div style={{fontWeight:700,fontSize:'0.9rem',marginBottom:10}}>File {Math.min(done + 1, files.length)} of {files.length}</div>
                {STEPS.map((label, i) => {
                  const number = i + 1
                  const Mark = number < currentStep || currentStep === 3 ? IconCircleCheck : number === currentStep ? IconLoaderCircle : IconCircle
                  return (
                    <div key={label} style={{display:'flex',alignItems:'center',gap:8,padding:'4px 0',fontSize:'0.85rem',color:number <= currentStep ? '#F0EEFF' : '#6B6490'}}>
                      <Mark size={16} aria-hidden="true" /> {label}
                    </div>
                  )
                })}
              </div>
            )}

            {/* What AI generates */}
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(130px,100%),1fr))',gap:8,marginBottom:20}}>
              {AI_OUTPUTS.map(output => (
                <div key={output.label} style={{
                  padding:'12px 10px',borderRadius:10,
                  background:`${output.color}10`,border:`1px solid ${output.color}25`,
                  textAlign:'center'
                }}>
                  <div style={{fontSize:'1.3rem',marginBottom:4}}><output.icon size="1em" aria-hidden="true" /></div>
                  <div style={{fontWeight:700,fontSize:'0.75rem',color:output.color,marginBottom:2}}>{output.label}</div>
                  <div style={{fontSize:'0.65rem',color:'#6B6490',lineHeight:1.4}}>{output.desc}</div>
                </div>
              ))}
            </div>

            {toast && (
              <NotificationToast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
            )}

            {files.length > 0 && !uploading && (
              <button
                className="btn btn-primary"
                style={{width:'100%',padding:'15px',fontSize:'1rem'}}
                onClick={handleUpload}
              >
                <IconZap size="1em" aria-hidden="true" /> Generate All ({files.length} file{files.length > 1 ? 's' : ''})
              </button>
            )}

            {files.length === 0 && (
              <EmptyState icon={IconUpload} line="No uploads yet. Start with one chapter of notes.">
                <button className="btn btn-primary" onClick={openFilePicker}>Choose a file</button>
              </EmptyState>
            )}

            <p style={{textAlign:'center',color:'#6B6490',fontSize:'0.72rem',marginTop:10}}>
              {uploading ? 'Processing can take a few minutes for multiple files' : 'Up to 10 files · Your files stay in your private library'}
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}