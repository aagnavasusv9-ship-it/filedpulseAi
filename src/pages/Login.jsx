import { useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { t, useLanguage } from '../lib/i18n.js'
import Brand from '../components/Brand.jsx'
import InstallButton from '../components/InstallButton.jsx'
import LanguageButton from '../components/LanguageButton.jsx'

// The loudness of a spoken sentence, drawn as bars.
const VOICE = [6, 14, 34, 58, 42, 66, 88, 61, 37, 18, 7, 5, 22, 47, 73, 96, 70, 52, 80, 57, 31, 12, 5, 9, 28, 55, 83, 64, 90, 49, 26, 11, 6, 19, 41, 68, 45, 24, 10, 5]

function PasswordField({ label, value, onChange, autoComplete, minLength }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="field">
      <label htmlFor="password">{label}</label>
      <div className="withbutton">
        <input id="password" type={shown ? 'text' : 'password'} autoComplete={autoComplete} minLength={minLength} required
          value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="link" onClick={() => setShown(!shown)}>{t(shown ? 'hide' : 'show')}</button>
      </div>
    </div>
  )
}

function Frame({ children }) {
  useLanguage()
  return (
    <div className="login">
      <main>
        <div className="row between"><Brand /><LanguageButton /></div>
        {children}
        <footer className="row small">
          <a href="/privacy.html">{t('privacy')}</a><a href="/terms.html">{t('terms')}</a><InstallButton />
        </footer>
      </main>
      <aside aria-hidden="true">
        <div className="voice">{VOICE.map((h, n) => <i key={n} style={{ height: `${h}%` }} />)}</div>
        <p>{t('tagline')}</p>
      </aside>
    </div>
  )
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  async function attempt(action, done) {
    setBusy(true)
    setMessage(null)
    const { error } = await action()
    if (error) setMessage({ bad: true, text: navigator.onLine ? error.message : t('offlineLogin') })
    else if (done) setMessage({ text: done })
    setBusy(false)
  }

  function forgot() {
    if (!email) return setMessage({ bad: true, text: t('resetNeedsEmail') })
    attempt(() => supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin }), t('resetSent'))
  }

  return (
    <Frame>
      <form onSubmit={(e) => { e.preventDefault(); attempt(() => supabase.auth.signInWithPassword({ email, password })) }}>
        <h1>{t('login')}</h1>
        <div className="field">
          <label htmlFor="email">{t('email')}</label>
          <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <PasswordField label={t('password')} value={password} onChange={setPassword} autoComplete="current-password" />
        {message && <p className={`note ${message.bad ? 'bad' : ''}`} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
        <button className="tall" disabled={busy}>{t(busy ? 'loggingIn' : 'login')}</button>
        <button type="button" className="quiet tall" disabled={busy} onClick={() =>
          attempt(() => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } }))}>
          {t('google')}
        </button>
        <button type="button" className="link" disabled={busy} onClick={forgot}>{t('forgot')}</button>
        <p className="muted small">{t('needApproval')}</p>
      </form>
    </Frame>
  )
}

/** Shown after someone opens the reset link from their email. */
export function NewPassword({ onDone }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    const { error: failed } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (failed) setError(failed.message)
    else onDone()
  }

  return (
    <Frame>
      <form onSubmit={save}>
        <h1>{t('newPassword')}</h1>
        <PasswordField label={t('newPassword')} value={password} onChange={setPassword} autoComplete="new-password" minLength={8} />
        {error && <p className="note bad" role="alert">{error}</p>}
        <button className="tall" disabled={busy}>{t('savePassword')}</button>
      </form>
    </Frame>
  )
}
