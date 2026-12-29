import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n.js'

const SILENT_AFTER_MS = 8000
const HEARD = 0.01
const BAR = 5 // pixels per reading, gap included

/** Draws the voice as it is recorded, and warns when the microphone hears nothing. */
export default function Meter({ stream, active }) {
  const canvas = useRef(null)
  const levels = useRef([])
  const [silent, setSilent] = useState(false)

  useEffect(() => {
    if (!stream || !active) return
    const audio = new AudioContext()
    const analyser = audio.createAnalyser()
    audio.createMediaStreamSource(stream).connect(analyser)
    audio.resume().catch(() => {})
    const samples = new Float32Array(analyser.fftSize)
    let lastHeard = Date.now()

    function draw() {
      const el = canvas.current
      if (!el) return
      const ratio = devicePixelRatio || 1
      const { clientWidth: w, clientHeight: h } = el
      if (el.width !== Math.round(w * ratio)) { el.width = Math.round(w * ratio); el.height = Math.round(h * ratio) }
      const ctx = el.getContext('2d')
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = getComputedStyle(el).color
      levels.current = levels.current.slice(-Math.ceil(w / BAR))
      levels.current.forEach((level, n) => {
        const height = Math.max(2, Math.min(1, level * 5) * h)
        ctx.fillRect(w - (levels.current.length - n) * BAR, (h - height) / 2, BAR - 2, height)
      })
    }

    const timer = setInterval(() => {
      if (audio.state !== 'running') { lastHeard = Date.now(); return } // not measuring, so not a warning
      analyser.getFloatTimeDomainData(samples)
      const level = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
      if (level > HEARD) lastHeard = Date.now()
      levels.current.push(level)
      draw()
      setSilent(Date.now() - lastHeard > SILENT_AFTER_MS)
    }, 100)
    return () => { clearInterval(timer); audio.close().catch(() => {}); setSilent(false) }
  }, [stream, active])

  return (
    <>
      <canvas className="wave" ref={canvas} role="img" aria-label={t('sound')} />
      {silent && <p className="note bad" role="alert">{t('silent')}</p>}
    </>
  )
}
