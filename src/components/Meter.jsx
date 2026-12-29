import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n.js'

const SILENT_AFTER_MS = 8000
const HEARD = 0.01

/** Shows how loud the microphone is, and warns when it hears nothing. */
export default function Meter({ stream, active }) {
  const bar = useRef(null)
  const [silent, setSilent] = useState(false)

  useEffect(() => {
    if (!stream || !active) return
    const audio = new AudioContext()
    const analyser = audio.createAnalyser()
    audio.createMediaStreamSource(stream).connect(analyser)
    audio.resume().catch(() => {})
    const samples = new Float32Array(analyser.fftSize)
    let lastHeard = Date.now()
    const timer = setInterval(() => {
      if (audio.state !== 'running') { lastHeard = Date.now(); return } // not measuring, so not a warning
      analyser.getFloatTimeDomainData(samples)
      const level = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
      if (level > HEARD) lastHeard = Date.now()
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, level * 5)})`
      setSilent(Date.now() - lastHeard > SILENT_AFTER_MS)
    }, 120)
    return () => { clearInterval(timer); audio.close().catch(() => {}); setSilent(false) }
  }, [stream, active])

  return (
    <>
      <div className="meter" role="img" aria-label={t('sound')}><div ref={bar} /></div>
      {silent && <p className="notice error" role="alert">{t('silent')}</p>}
    </>
  )
}
