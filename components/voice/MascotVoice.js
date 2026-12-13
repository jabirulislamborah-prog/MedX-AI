'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'

// Drilly avatar with idle / listening / thinking / speaking states.
// The "mouth" is a small pulsing bar under the avatar; waveform bars are
// pure CSS (no Web Audio analyser needed, so no extra mic permission).
export default function MascotVoice({ state = 'idle', caption = '', interim = '', listening = false, sttSupported = true, ttsSupported = true }) {
  const [pulse, setPulse] = useState(0)
  const timer = useRef(null)

  useEffect(() => {
    if (state !== 'speaking' && state !== 'listening') return undefined
    timer.current = setInterval(() => setPulse((p) => p + 1), 220)
    return () => clearInterval(timer.current)
  }, [state])

  const scale = state === 'speaking' ? 1.06 : state === 'listening' ? 1.03 : 1
  const bars = [0.5, 0.9, 0.4, 1, 0.6, 0.8, 0.5]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, width: '100%' }}>
      <div style={{ position: 'relative', width: 180, height: 180 }}>
        <div
          aria-hidden
          style={{
            position: 'absolute', inset: -18, borderRadius: '50%',
            background: state === 'listening'
              ? 'radial-gradient(circle, rgba(0,210,160,0.35), transparent 70%)'
              : state === 'speaking'
                ? 'radial-gradient(circle, rgba(108,92,231,0.4), transparent 70%)'
                : 'radial-gradient(circle, rgba(255,255,255,0.06), transparent 70%)',
            transition: 'background 0.4s',
            animation: state === 'idle' ? 'float 4s ease-in-out infinite' : 'none',
          }}
        />
        <Image
          src="/mascots/master.png"
          alt="Drilly — your voice study buddy"
          width={180}
          height={180}
          priority
          style={{
            width: 180, height: 180, objectFit: 'contain',
            transform: `scale(${scale})`,
            transition: 'transform 0.25s ease',
            filter: 'drop-shadow(0 0 24px rgba(108,92,231,0.55))',
          }}
        />
        {(state === 'speaking' || state === 'listening') && (
          <div aria-hidden style={{ display: 'flex', gap: 4, justifyContent: 'center', marginTop: 6 }}>
            {bars.map((b, i) => (
              <span
                key={i}
                style={{
                  width: 5,
                  height: 10 + Math.round(b * 14 * (0.6 + 0.4 * Math.abs(Math.sin((pulse + i) * 1.3)))),
                  borderRadius: 3,
                  background: state === 'listening' ? '#00D2A0' : '#8B7CF6',
                  transition: 'height 0.18s',
                  display: 'inline-block',
                }}
              />
            ))}
          </div>
        )}
      </div>

      <div style={{ minHeight: 28, textAlign: 'center', maxWidth: 560 }} aria-live="polite">
        {interim ? (
          <p style={{ color: '#A29BCC', fontSize: '0.9rem', margin: 0, fontStyle: 'italic' }}>“{interim}”</p>
        ) : caption ? (
          <p style={{ color: '#E0DFF8', fontSize: '1rem', margin: 0, lineHeight: 1.6 }}>“{caption}”</p>
        ) : (
          <p style={{ color: '#6B6490', fontSize: '0.85rem', margin: 0 }}>
            {state === 'thinking' ? 'Drilly is thinking…' : state === 'listening' ? 'Listening — speak now' : 'Tap the mic and talk to Drilly'}
          </p>
        )}
      </div>

      {!sttSupported && (
        <p style={{ color: '#FDCB6E', fontSize: '0.8rem', margin: 0, textAlign: 'center', maxWidth: 420 }}>
          Voice input isn’t available in this browser — you can type your answer below. Drilly will still read replies aloud.
        </p>
      )}
      {!ttsSupported && (
        <p style={{ color: '#FDCB6E', fontSize: '0.8rem', margin: 0, textAlign: 'center', maxWidth: 420 }}>
          Spoken replies aren’t available on this device — captions show what Drilly says.
        </p>
      )}
      {listening && (
        <p style={{ color: '#6B6490', fontSize: '0.72rem', margin: 0, textAlign: 'center' }}>
          Audio is transcribed in your browser. Only the text is saved.
        </p>
      )}
    </div>
  )
}
