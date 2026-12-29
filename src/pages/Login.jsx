import { useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { t, useLanguage } from '../lib/i18n.js'
import LanguageButton from '../components/LanguageButton.jsx'

export default function Login() {
  useLanguage()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function attempt(action) {
    setBusy(true)
    setMessage('')
    const { error } = await action()
    if (error) setMessage(navigator.onLine ? error.message : t('offlineLogin'))
    setBusy(false)
  }

  return (
    <main className="page narrow">
      <div className="row between"><h1>FieldPulse AI</h1><LanguageButton /></div>
      <p className="muted">{t('tagline')}</p>
      <form className="card" onSubmit={(e) => {
        e.preventDefault()
        attempt(() => supabase.auth.signInWithPassword({ email, password }))
      }}>
        <label>{t('email')}
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>{t('password')}
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button disabled={busy}>{t(busy ? 'loggingIn' : 'login')}</button>
        <button type="button" className="quiet" disabled={busy} onClick={() =>
          attempt(() => supabase.auth.signInWithOAuth({
            provider: 'google', options: { redirectTo: window.location.origin },
          }))}>
          {t('google')}
        </button>
        {message && <p className="notice error" role="alert">{message}</p>}
      </form>
      <p className="muted small">{t('needApproval')}</p>
      <p className="small"><a href="/privacy.html">Privacy</a> · <a href="/terms.html">Terms</a></p>
    </main>
  )
}
