'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

// Minimal shape of the browser SpeechRecognition API we use (it isn't in the
// standard TS DOM lib). Vendor-prefixed as webkitSpeechRecognition in Chrome.
interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  abort: () => void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike

/**
 * Voice search via the Web Speech API. `start()` begins listening and calls
 * `onResult` with the recognised transcript. `supported` is false when the API
 * is unavailable — note it requires a secure context (https or localhost), so it
 * stays unsupported when the app is served over plain http on a LAN IP.
 */
export function useVoiceSearch(onResult: (text: string) => void) {
  const [supported, setSupported] = useState(false)
  const [listening, setListening] = useState(false)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  // Keep the latest callback without re-initialising recognition each render.
  const cbRef = useRef(onResult)
  cbRef.current = onResult

  useEffect(() => {
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor
      webkitSpeechRecognition?: SpeechRecognitionCtor
    }
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
    // The API needs both the constructor and a secure context — Chrome blocks
    // microphone access over plain http (except on localhost), so gating on
    // isSecureContext hides the button where it could only ever fail.
    if (!Ctor || !window.isSecureContext) return
    setSupported(true)
    const rec = new Ctor()
    rec.lang = 'en-US'
    rec.interimResults = false
    rec.maxAlternatives = 1
    rec.onresult = e => {
      const transcript = e.results[0]?.[0]?.transcript
      if (transcript) cbRef.current(transcript)
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    recRef.current = rec
    return () => { try { rec.abort() } catch { /* already stopped */ } }
  }, [])

  const start = useCallback(() => {
    if (!recRef.current || listening) return
    try {
      recRef.current.start()
      setListening(true)
    } catch {
      setListening(false)
    }
  }, [listening])

  return { supported, listening, start }
}
