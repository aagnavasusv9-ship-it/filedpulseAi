import { useRef, useState } from 'react'
import { callFunction, callRpc, supabase } from '../lib/supabase.js'
import { TOPICS, clock, istTime, qualityFlags, recordedAt } from '../lib/quality.js'

export default function InterviewCard({ interview: i, surveyor, copies, extended, onChange }) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [draft, setDraft] = useState(null)
  const [rejecting, setRejecting] = useState(null)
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
  const review = (status, note = null) => act('Saving…', async () => {
    await callRpc('review_interview', { p_interview_id: i.id, p_status: status, p_note: note })
    setRejecting(null)
  })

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
    <article className="card">
      <div className="row between">
        <h3>{i.village}</h3>
        <div className="row">
          {i.review_status === 'accepted' && <span className="badge good">Accepted</span>}
          {i.review_status === 'rejected' && <span className="badge bad">Rejected</span>}
          {i.is_test_record && <span className="badge">Practice</span>}
          {copies > 0 && <span className="badge bad">Same audio as {copies} other(s)</span>}
          {flags.map((f) => <span className="badge warn" key={f}>{f}</span>)}
        </div>
      </div>
      <p>{i.mandal}, {i.district} · {surveyor}</p>
      <p className="muted">
        {istTime(recordedAt(i))} IST · {clock(i.duration_seconds)}
        {i.latitude != null && <> · <a target="_blank" rel="noreferrer"
          href={`https://www.openstreetmap.org/?mlat=${i.latitude}&mlon=${i.longitude}#map=16/${i.latitude}/${i.longitude}`}>Map</a></>}
      </p>
      {i.review_status === 'rejected' && <p className="notice">Reason given: {i.review_note}</p>}

      {i.analysis && (
        <section className="analysis">
          <p>{i.analysis.summary}</p>
          {i.analysis.issues.length > 0 && (
            <ul>{i.analysis.issues.map((x, n) => (
              <li key={n}><b>{TOPICS[x.topic] ?? x.topic}</b>{x.urgent && <span className="badge bad">Urgent</span>} {x.detail}</li>
            ))}</ul>
          )}
          <p className="muted small">Written by AI from the verified transcript.</p>
        </section>
      )}

      {url ? <audio controls src={url} ref={audio} onLoadedMetadata={(e) => {
        if (!seekTo.current) return
        e.currentTarget.currentTime = seekTo.current
        seekTo.current = 0
        e.currentTarget.play().catch(() => {})
      }} /> : <button className="quiet" onClick={loadAudio}>Load audio</button>}

      {i.question_marks?.length > 0 && (
        <details>
          <summary>Questions asked ({i.question_marks.length})</summary>
          <ol className="marks">{i.question_marks.map((m, n) => (
            <li key={n}><button className="quiet" onClick={() => playFrom(m.at)}>{clock(m.at)}</button> {m.q}</li>
          ))}</ol>
        </details>
      )}

      {extended && (rejecting === null ? (
        <div className="row">
          {i.review_status !== 'accepted' && <button disabled={!!busy} onClick={() => review('accepted')}>Accept</button>}
          {i.review_status !== 'rejected' && <button className="quiet" disabled={!!busy} onClick={() => setRejecting('')}>Reject</button>}
          {i.review_status !== 'new' && <button className="quiet" disabled={!!busy} onClick={() => review('new')}>Undo review</button>}
        </div>
      ) : (
        <form className="wide" onSubmit={(e) => { e.preventDefault(); review('rejected', rejecting) }}>
          <label>Reason (the surveyor will see this)
            <input autoFocus required maxLength={500} value={rejecting} onChange={(e) => setRejecting(e.target.value)} />
          </label>
          <div className="row">
            <button className="danger" disabled={!!busy || !rejecting.trim()}>Reject interview</button>
            <button type="button" className="quiet" onClick={() => setRejecting(null)}>Cancel</button>
          </div>
        </form>
      ))}

      {canApprove && <button className="quiet" disabled={!!busy} onClick={approve}>{busy || 'Approve and transcribe'}</button>}
      {i.ai_processing_approved && !i.transcript_verified && (
        <button className="quiet" disabled={!!busy} onClick={() => act('Transcribing…', transcribe)}>
          {busy || (i.transcript ? 'Transcribe again' : i.transcription_status === 'failed' ? 'Retry transcription' : 'Transcribe')}
        </button>
      )}
      {extended && i.transcript_verified && i.is_test_record && i.ai_processing_approved && !i.analysis && (
        <button className="quiet" disabled={!!busy} onClick={() => act('Finding issues…', analyse)}>{busy || 'Find issues'}</button>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}

      {i.transcript && (
        <details open={draft !== null || undefined}>
          <summary>Transcript {i.transcript_verified ? '(verified)' : '(not verified)'}</summary>
          {draft === null ? <>
            <p className="transcript">{i.verified_transcript || i.transcript}</p>
            <button className="quiet" onClick={() => setDraft(i.verified_transcript || i.transcript)}>
              {i.transcript_verified ? 'Edit' : 'Check and verify'}
            </button>
          </> : <>
            <textarea rows={10} aria-label="Transcript" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="row">
              <button disabled={!!busy || !draft.trim()} onClick={verify}>{busy || 'Save as verified'}</button>
              <button className="quiet" onClick={() => setDraft(null)}>Cancel</button>
            </div>
          </>}
        </details>
      )}
    </article>
  )
}
