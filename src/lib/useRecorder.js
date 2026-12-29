import { useEffect, useRef, useState } from 'react'
import { deleteDraft, saveDraftPiece } from './db.js'

const PIECE_MS = 5000
// Clear for speech, and an hour stays under Gemini's request limit.
const BITRATE = 32000

function locate() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => resolve({ latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  })
}

/** Records one interview at a time. `onDone` receives it when recording ends for any reason. */
export function useRecorder(onDone) {
  const [state, setState] = useState('idle') // idle | starting | recording | paused | saving
  const [seconds, setSeconds] = useState(0)
  const [gps, setGps] = useState(undefined) // undefined: looking, null: unavailable
  const [stream, setStream] = useState(null)
  const recorder = useRef(null)
  const meta = useRef(null)
  // Recorded time leaves out pauses: finished stretches, plus the one running now.
  const time = useRef({ done: 0, since: null })
  const elapsed = () => (time.current.done + (time.current.since ? Date.now() - time.current.since : 0)) / 1000
  const active = state === 'recording' || state === 'paused'

  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setSeconds(Math.floor(elapsed())), 500)
    const warn = (e) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    // Keep the screen on: many phones cut the microphone when it locks.
    let lock
    const keepAwake = () => {
      if (document.visibilityState === 'visible') {
        navigator.wakeLock?.request('screen').then((l) => { lock = l }, () => {})
      }
    }
    keepAwake()
    document.addEventListener('visibilitychange', keepAwake)
    return () => {
      clearInterval(timer)
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', keepAwake)
      lock?.release().catch(() => {})
    }
  }, [active])

  async function start(details) {
    setState('starting')
    setSeconds(0)
    setGps(undefined)
    let mic
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(mic, { audioBitsPerSecond: BITRATE })
      const info = { ...details, id: crypto.randomUUID(), date: Date.now(), gps: null }
      const pieces = []

      // Recording starts at once; the location is added when it arrives.
      const located = locate().then((position) => { info.gps = position; setGps(position) })

      rec.ondataavailable = ({ data }) => {
        if (!data.size) return
        pieces.push(data)
        saveDraftPiece({
          id: info.id, seq: pieces.length, blob: data, meta: { ...info, marks: [...info.marks] },
          seconds: Math.floor(elapsed()), savedAt: Date.now(),
        })
          .catch((e) => console.warn('Backup piece not saved:', e))
      }
      rec.onstop = async () => {
        const duration = Math.floor(elapsed())
        setState('saving')
        mic.getTracks().forEach((track) => track.stop())
        setStream(null)
        await located
        try {
          if (duration < 1 || !pieces.length) {
            await deleteDraft(info.id).catch(() => {})
            await onDone(null)
          } else {
            await onDone({ ...info, duration, synced: false, audio: new Blob(pieces, { type: rec.mimeType }) })
          }
        } finally {
          setState('idle')
        }
      }

      recorder.current = rec
      meta.current = info
      time.current = { done: 0, since: Date.now() }
      setStream(mic)
      rec.start(PIECE_MS)
      setState('recording')
    } catch (e) {
      mic?.getTracks().forEach((track) => track.stop())
      setState('idle')
      throw e
    }
  }

  const stop = () => { if (recorder.current?.state !== 'inactive') recorder.current?.stop() }

  function pause() {
    if (recorder.current?.state !== 'recording') return
    recorder.current.pause()
    time.current = { done: elapsed() * 1000, since: null }
    setState('paused')
  }
  function resume() {
    if (recorder.current?.state !== 'paused') return
    recorder.current.resume()
    time.current.since = Date.now()
    setState('recording')
  }

  /** Notes when a question was asked, so admins can jump straight to the answer. */
  const mark = (question) => meta.current.marks.push({ q: question, at: Math.floor(elapsed()) })

  return { state, active, seconds, gps, stream, start, stop, pause, resume, mark }
}
