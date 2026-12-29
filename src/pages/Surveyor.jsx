import { useCallback, useEffect, useState } from 'react'
import { fetchAllInterviews, supabase } from '../lib/supabase.js'
import { localInterviews, recoverDrafts, saveInterview } from '../lib/db.js'
import { syncPending } from '../lib/sync.js'
import { clock, istDay } from '../lib/quality.js'
import { cachedQuestions, loadQuestions } from '../lib/questions.js'
import { t, useLanguage } from '../lib/i18n.js'
import Brand from '../components/Brand.jsx'
import Icon from '../components/Icon.jsx'
import Meter from '../components/Meter.jsx'
import Questions from '../components/Questions.jsx'
import { useRecorder } from '../lib/useRecorder.js'

// `district` is the database's name for this field. It holds the assembly constituency.
const FIELDS = [['district', 'constituency'], ['mandal', 'mandal'], ['village', 'village']]

const fromCloud = (r) => ({
  id: r.id, district: r.district, mandal: r.mandal, village: r.village,
  date: new Date(r.recorded_at ?? r.created_at).getTime(), duration: r.duration_seconds,
  synced: true, audio_path: r.audio_path, isTest: r.is_test_record, gps: r.latitude != null,
})

const PLACE = 'fieldpulse_place_2' // the first version remembered a district here
const EMPTY = { district: '', mandal: '', village: '' }
const tidy = (text) => text.trim().replace(/\s+/g, ' ')
const LOW_SPACE = 100 * 1024 * 1024

export default function Surveyor({ userId, onBusy, account }) {
  useLanguage()
  // Several interviews usually happen in one village, so start from the last place.
  const [place, setPlace] = useState(() => ({ ...EMPTY, ...JSON.parse(localStorage.getItem(PLACE) ?? '{}') }))
  const [questions, setQuestions] = useState(cachedQuestions)
  const [consent, setConsent] = useState(false)
  const [aiConsent, setAiConsent] = useState(false)
  const [isTest, setIsTest] = useState(false)
  const [tab, setTab] = useState('record')
  const [items, setItems] = useState([])
  const [message, setMessage] = useState('')
  const [unsaved, setUnsaved] = useState(null)
  const [online, setOnline] = useState(navigator.onLine)

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])

  const refresh = useCallback(async () => {
    const local = await localInterviews(userId)
    const merge = (cloud) => {
      const map = new Map(cloud.map((r) => [r.id, r]))
      for (const i of local) map.set(i.id, { ...i, ...map.get(i.id) })
      setItems((old) => {
        const urls = new Map(old.map((i) => [i.id, i.url])) // keep audio that is already loaded
        return [...map.values()].map((i) => ({ ...i, url: urls.get(i.id) })).sort((a, b) => b.date - a.date)
      })
    }
    if (!navigator.onLine) return merge([])
    try {
      merge((await fetchAllInterviews(userId)).map(fromCloud))
    } catch (e) {
      console.warn('Cloud history unavailable:', e)
      merge([])
    }
  }, [userId])

  const sync = useCallback(async () => {
    if (!navigator.onLine) return
    const { sent, failed, error, needsLogin } = await syncPending(userId)
    if (needsLogin) setMessage(t('loginAgain'))
    else if (error) setMessage(t('waiting', { n: failed, error }))
    else if (sent) setMessage(t('uploaded', { n: sent }))
    if (sent) await refresh()
  }, [userId, refresh])

  useEffect(() => {
    // Ask the browser not to clear waiting recordings when storage runs low.
    navigator.storage?.persist?.()
    navigator.storage?.estimate?.().then(({ quota, usage }) => { if (quota - usage < LOW_SPACE) setMessage(t('lowSpace')) })
    loadQuestions().then((list) => setQuestions(list ?? []), (e) => console.warn('Using saved questions:', e))
    recoverDrafts(userId)
      .then((n) => { if (n) setMessage(t('recovered', { n })) })
      .catch((e) => console.error('Recovery failed:', e))
      .then(refresh)
      .then(sync)
    window.addEventListener('online', sync)
    // Back online after a long gap, uploads must wait for the login to be renewed.
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') setTimeout(sync)
    })
    const retry = setInterval(sync, 60_000)
    return () => {
      window.removeEventListener('online', sync)
      data.subscription.unsubscribe()
      clearInterval(retry)
    }
  }, [userId, refresh, sync])

  async function save(interview) {
    if (!interview) return setMessage(t('tooShort'))
    try {
      await saveInterview(interview)
    } catch (e) {
      console.error(e)
      setUnsaved(interview)
      return setMessage(t('notSaved'))
    }
    setUnsaved(null)
    // Consent belongs to one person, so it is asked again every time.
    setConsent(false)
    setAiConsent(false)
    setMessage(t(navigator.onLine ? 'uploading' : 'savedLocal'))
    await refresh()
    sync()
  }

  const { state, active, seconds, gps, stream, start, stop, pause, resume, mark } = useRecorder(save)
  const busy = state !== 'idle' || Boolean(unsaved)
  useEffect(() => { onBusy(busy) }, [busy, onBusy])

  async function begin(e) {
    e.preventDefault()
    setMessage('')
    const where = { district: tidy(place.district), mandal: tidy(place.mandal), village: tidy(place.village) }
    setPlace(where)
    localStorage.setItem(PLACE, JSON.stringify(where))
    try {
      await start({
        surveyor_id: userId, ...where, consent: true, aiConsent, isTest,
        marks: questions.length ? [{ q: questions[0].text_en, at: 0 }] : [],
      })
    } catch (err) {
      console.error(err)
      setMessage(t(err.name === 'NotAllowedError' ? 'micBlocked' : 'micFailed'))
    }
  }

  async function loadAudio(item) {
    const { data, error } = await supabase.storage.from('interview-audio').createSignedUrl(item.audio_path, 3600)
    if (error) return setMessage(t('audioFailed'))
    setItems((all) => all.map((i) => (i.id === item.id ? { ...i, url: data.signedUrl } : i)))
  }

  const waiting = items.filter((i) => !i.synced).length
  const today = items.filter((i) => istDay(i.date) === istDay(Date.now())).length
  const complete = consent && Object.values(place).every((v) => v.trim())

  return (
    <div className={`field-app ${active ? 'live' : ''}`}>
      <header className="bar"><Brand /><div className="row">{account}</div></header>

      {!active && (
        <nav className="tabs">
          <button aria-pressed={tab === 'record'} onClick={() => setTab('record')} disabled={busy}><Icon name="mic" />{t('newInterview')}</button>
          <button aria-pressed={tab === 'history'} onClick={() => setTab('history')} disabled={busy}>
            <Icon name="list" />{t('history')}{waiting > 0 && <b className="count">{waiting}</b>}
          </button>
        </nav>
      )}

      <main>
        {!online && <p className="note warn">{t('offline')}</p>}
        {message && <p className="note" role="status">{message}</p>}

        {tab === 'record' && (
          <form className="record" onSubmit={begin}>
            {!active && (
              <fieldset disabled={busy}>
                <h1>{t('where')}</h1>
                {FIELDS.map(([field, label]) => (
                  <div className="field" key={field}>
                    <label htmlFor={field}>{t(label)}</label>
                    <input id={field} value={place[field]} maxLength={120} required list={`known-${field}`} autoComplete="off"
                      onChange={(e) => setPlace({ ...place, [field]: e.target.value })} />
                    <datalist id={`known-${field}`}>
                      {[...new Set(items.map((i) => i[field]))].map((v) => <option key={v} value={v} />)}
                    </datalist>
                  </div>
                ))}
                <h2>{t('permission')}</h2>
                {[['consent', consent, setConsent], ['aiConsent', aiConsent, setAiConsent], ['practice', isTest, setIsTest]].map(([label, on, set]) => (
                  <label className="check" key={label}>
                    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span>{t(label)}</span>
                  </label>
                ))}
              </fieldset>
            )}

            {active && questions.length > 0 && <Questions questions={questions} onAsk={(q) => mark(q.text_en)} />}

            <section className="recorder">
              {active ? <>
                <p>{place.village}, {place.mandal}</p>
                <div className="clock">{clock(seconds)}</div>
                <Meter stream={stream} active={state === 'recording'} />
                {state === 'paused' && <p className="note warn" role="status">{t('paused')}</p>}
                <p className="small">
                  {gps === undefined ? t('locating') : gps ? t('located', { m: Math.round(gps.accuracy) }) : t('noLocation')}
                </p>
                <button type="button" className="recordbutton stop" onClick={stop}><i /><span>{t('stop')}</span></button>
                {state === 'recording'
                  ? <button type="button" className="quiet" onClick={pause}>{t('pause')}</button>
                  : <button type="button" className="quiet" onClick={resume}>{t('resume')}</button>}
              </> : unsaved
                ? <button type="button" className="tall" onClick={() => save(unsaved)}>{t('retrySave')}</button>
                : <>
                  <button className="recordbutton" disabled={busy || !complete}>
                    <i /><span>{t(state === 'starting' ? 'starting' : state === 'saving' ? 'saving' : 'start')}</span>
                  </button>
                  {state === 'idle' && !complete && <p className="small muted">{t('fillFirst')}</p>}
                </>}
            </section>
          </form>
        )}

        {tab === 'history' && (
          <section className="history">
            <div className="row between">
              <p>{t('tally', { today, total: items.length })}</p>
              {waiting > 0 && <button onClick={sync}>{t('uploadNow')}</button>}
            </div>
            {waiting > 0 && <p className="mark warn">{t('toUpload', { n: waiting })}</p>}
            {!items.length && <p className="muted">{t('none')}</p>}
            {items.map((i) => (
              <article key={i.id}>
                <div className="row between">
                  <h3>{i.village}</h3>
                  <span className={`mark ${i.synced ? 'good' : 'warn'}`}>
                    {t(i.synced ? 'isUploaded' : 'onPhone')}
                  </span>
                </div>
                <p>{i.mandal}, {i.district}{i.isTest && ` (${t('isPractice')})`}</p>
                <p className="muted small">{new Date(i.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}, {clock(i.duration)}, {t(i.gps ? 'gpsSaved' : 'noGps')}</p>
                {i.audio ? <LocalAudio blob={i.audio} />
                  : i.url ? <audio controls src={i.url} />
                    : <button className="link" onClick={() => loadAudio(i)}>{t('loadAudio')}</button>}
              </article>
            ))}
          </section>
        )}
      </main>
    </div>
  )
}

function LocalAudio({ blob }) {
  const [url, setUrl] = useState()
  useEffect(() => {
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return <audio controls src={url} />
}
