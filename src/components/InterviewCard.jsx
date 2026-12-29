import { useRef, useState } from 'react'
import { callFunction, callRpc, supabase } from '../lib/supabase.js'
import Icon from './Icon.jsx'
import { TOPICS, clock, istTime, qualityFlags, recordedAt } from '../lib/quality.js'

export default function InterviewCard({ interview: i, surveyor, copies, extended, onChange }) {
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [draft, setDraft] = useState(null)
  const audio = useRef(null)
  const seekTo = useRef(0)
  const flags = qualityFlags(i)
  const canApprove = i.is_test_record && i.consent_given && i.ai_consent_given && !i.ai_processing_approved

  async function act(label, work) {
    setBusy(label)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
      onChange()
    }
  }

  async function playFrom(seconds) {
    if (audio.current) {
      audio.current.currentTime = seconds
      return audio.current.play().catch(() => {})
    }
    seekTo.current = seconds
    await loadAudio()
  }

  const analyse = () => callFunction('analyse-interview', { interview_id: i.id })
  async function loadAudio() {
    const { data, error: e } = await supabase.storage.from('interview-audio').createSignedUrl(i.audio_path, 3600)
    if (e) setError('Could not load the audio.')
    else setUrl(data.signedUrl)
  }

  const transcribe = () => callFunction('transcribe-audio', { interview_id: i.id })
  const approve = () => {
    if (!confirm('Is this a made-up practice interview, recorded with AI consent? Its audio will be sent to Google Gemini.')) return
    act('Transcribing…', async () => {
      await callRpc('approve_ai_interview', { p_interview_id: i.id })
      await transcribe()
    })
  }
  const verify = () => {
    if (!confirm('Have you checked this transcript against the audio?')) return
    act('Saving…', async () => {
      await callRpc('verify_interview_transcript', { p_interview_id: i.id, p_verified_transcript: draft })
      setDraft(null)
      if (!extended) return
      setBusy('Finding issues…')
      await analyse().catch((e) => { throw new Error(`Transcript saved, but finding issues failed: ${e.message}`) })
    })
  }

  return (
    <article className={open ? 'open' : ''}>
      <button className="ivrow" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span><b>{i.village}</b><small>{i.mandal}, {i.district}</small></span>
        <span>{surveyor}</span>
        <span>{istTime(recordedAt(i))}</span>
        <span className="num">{clock(i.duration_seconds)}</span>
        <span className="marks">
          {i.is_test_record && <span className="mark">Practice</span>}
          {copies > 0 && <span className="mark bad">Same audio as {copies} other(s)</span>}
          {flags.map((f) => <span className="mark warn" key={f}>{f}</span>)}
        </span>
        <Icon name="chevron" size={18} />
      </button>

      {open && (
        <div className="ivbody">
          <section>
            {url ? <audio controls src={url} ref={audio} onLoadedMetadata={(e) => {
              if (!seekTo.current) return
              e.currentTarget.currentTime = seekTo.current
              seekTo.current = 0
              e.currentTarget.play().catch(() => {})
            }} /> : <button className="quiet" onClick={loadAudio}>Load recording</button>}

            {i.question_marks?.length > 0 && <>
              <h3>Questions asked</h3>
              <ol className="asked">{i.question_marks.map((m, n) => (
                <li key={n}><button className="link num" onClick={() => playFrom(m.at)}>{clock(m.at)}</button><span>{m.q}</span></li>
              ))}</ol>
            </>}

            {i.latitude != null && (
              <p><a target="_blank" rel="noreferrer"
                href={`https://www.openstreetmap.org/?mlat=${i.latitude}&mlon=${i.longitude}#map=16/${i.latitude}/${i.longitude}`}>
                Show where it was recorded</a> <span className="muted">(within {Math.round(i.gps_accuracy)} m)</span></p>
            )}

            {error && <p className="note bad" role="alert">{error}</p>}
          </section>

          <section>
            {i.analysis && <>
              <p>{i.analysis.summary}</p>
              <ul className="issues">{i.analysis.issues.map((x, n) => (
                <li key={n}><b>{TOPICS[x.topic] ?? x.topic}</b> {x.detail} {x.urgent && <span className="mark bad">Urgent</span>}</li>
              ))}</ul>
              <p className="muted small">Written by AI from the verified transcript.</p>
            </>}
            {extended && i.transcript_verified && i.is_test_record && i.ai_processing_approved && !i.analysis && (
              <button className="quiet" disabled={!!busy} onClick={() => act('Finding issues…', analyse)}>{busy || 'Find issues'}</button>
            )}

            {i.transcript && <h3>Transcript <span className={`mark ${i.transcript_verified ? 'good' : 'warn'}`}>{i.transcript_verified ? 'Verified' : 'Not verified'}</span></h3>}
            {i.transcript && (draft === null ? <>
              <p className="transcript">{i.verified_transcript || i.transcript}</p>
              <button className="quiet" onClick={() => setDraft(i.verified_transcript || i.transcript)}>
                {i.transcript_verified ? 'Edit' : 'Check and verify'}
              </button>
            </> : <>
              <textarea rows={10} aria-label="Transcript" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <div className="row">
                <button disabled={!!busy || !draft.trim()} onClick={verify}>{busy || 'Save as verified'}</button>
                <button className="link" onClick={() => setDraft(null)}>Cancel</button>
              </div>
            </>)}

            {canApprove && <button className="quiet" disabled={!!busy} onClick={approve}>{busy || 'Approve and transcribe'}</button>}
            {i.ai_processing_approved && !i.transcript_verified && (
              <button className="quiet" disabled={!!busy} onClick={() => act('Transcribing…', transcribe)}>
                {busy || (i.transcript ? 'Transcribe again' : i.transcription_status === 'failed' ? 'Retry transcription' : 'Transcribe')}
              </button>
            )}
            {!i.transcript && !i.ai_processing_approved && !canApprove && (
              <p className="muted">No transcript. During testing, AI only reads practice interviews with AI consent.</p>
            )}
          </section>
        </div>
      )}
    </article>
  )
}
