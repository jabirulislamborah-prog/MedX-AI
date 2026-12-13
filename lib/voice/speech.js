'use client'

// Phase 1 voice provider: browser-native Web Speech API only (free, no keys).
// Phase 2 will swap this file for server-proxied Whisper STT + hosted TTS
// behind the same function signatures — callers must not import
// SpeechRecognition/speechSynthesis directly.

export function isTTSSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function isSTTSupported() {
  if (typeof window === 'undefined') return false
  return 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window
}

export function getRecognitionCtor() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

// Split streamed text into speakable sentences (also works around Chrome's
// ~15s utterance cutoff by keeping each utterance short).
export function splitSentences(text) {
  if (!text) return []
  const matches = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || []
  return matches.map((s) => s.trim()).filter(Boolean)
}

// Strip markdown/lists so TTS does not read symbols aloud.
export function cleanForSpeech(text) {
  if (!text) return ''
  return String(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>\-•|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function pickVoice() {
  try {
    const voices = window.speechSynthesis.getVoices() || []
    if (!voices.length) return null
    const en = voices.filter((v) => /^en[-_]/i.test(v.lang || ''))
    const preferred = en.find((v) => /google us english/i.test(v.name))
      || en.find((v) => /natural/i.test(v.name))
      || en.find((v) => /en[-_]US/i.test(v.lang))
      || en[0]
    return preferred || voices[0] || null
  } catch {
    return null
  }
}

// Speak text sentence-by-sentence. Returns a cancel function.
// onState: 'speaking' | 'done'
export function speak(text, { onState, rate = 0.95 } = {}) {
  if (!isTTSSupported()) {
    onState?.('done')
    return () => {}
  }
  const sentences = splitSentences(cleanForSpeech(text))
  if (!sentences.length) {
    onState?.('done')
    return () => {}
  }
  window.speechSynthesis.cancel()
  const voice = pickVoice()
  let index = 0
  let cancelled = false

  const next = () => {
    if (cancelled || index >= sentences.length) {
      onState?.('done')
      return
    }
    onState?.('speaking')
    const utterance = new SpeechSynthesisUtterance(sentences[index])
    if (voice) utterance.voice = voice
    utterance.rate = rate
    utterance.pitch = 1
    utterance.onend = () => {
      index += 1
      next()
    }
    utterance.onerror = () => {
      index += 1
      next()
    }
    window.speechSynthesis.speak(utterance)
  }
  next()

  return () => {
    cancelled = true
    try { window.speechSynthesis.cancel() } catch {}
  }
}

export function cancelSpeech() {
  if (isTTSSupported()) {
    try { window.speechSynthesis.cancel() } catch {}
  }
}

// Create a recognizer. Callbacks receive interim/final transcripts.
// Returns { start, stop } or null when unsupported.
export function createRecognizer({ onInterim, onFinal, onError, onEnd, lang = 'en-US' } = {}) {
  const Ctor = getRecognitionCtor()
  if (!Ctor) return null
  const recognition = new Ctor()
  recognition.lang = lang
  recognition.interimResults = true
  recognition.continuous = false
  recognition.maxAlternatives = 1

  recognition.onresult = (event) => {
    let interim = ''
    let final = ''
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const transcript = event.results[i][0]?.transcript || ''
      if (event.results[i].isFinal) final += transcript
      else interim += transcript
    }
    if (interim) onInterim?.(interim.trim())
    if (final) onFinal?.(final.trim())
  }
  recognition.onerror = (event) => onError?.(event?.error || 'recognition-error')
  recognition.onend = () => onEnd?.()

  return {
    start() {
      try { recognition.start() } catch {}
    },
    stop() {
      try { recognition.stop() } catch {}
    },
    abort() {
      try { recognition.abort() } catch {}
    },
  }
}
