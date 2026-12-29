import { useCallback, useEffect, useState } from 'react'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { supabase } from './lib/supabase.js'
import { t, useLanguage } from './lib/i18n.js'
import LanguageButton from './components/LanguageButton.jsx'
import Login from './pages/Login.jsx'
import Surveyor from './pages/Surveyor.jsx'
import Admin from './pages/Admin.jsx'

// Remembers the last approved surveyor so the recorder still opens with no
// signal, even after the login token has expired. It only unlocks recording
// onto this phone: uploading always needs a real login.
const CACHE = 'fieldpulse_surveyor'
const cachedSurveyor = () => localStorage.getItem(CACHE)

export default function App() {
  useLanguage()
  // undefined: checking, null: logged out. A known surveyor starts straight away,
  // because renewing an expired login can hang for half a minute on a bad signal.
  const [userId, setUserId] = useState(() => cachedSurveyor() ?? undefined)
  const [role, setRole] = useState(null)
  const [recording, setRecording] = useState(false)

  const checkSession = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession()
    if (data.session) return setUserId(data.session.user.id)
    const noNetwork = !navigator.onLine || isAuthRetryableFetchError(error)
    setUserId(noNetwork ? cachedSurveyor() : null)
  }, [])

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) setUserId(session.user.id)
      else if (event === 'SIGNED_OUT') {
        localStorage.removeItem(CACHE)
        setUserId(null)
      } else setTimeout(checkSession) // Supabase calls must not run inside this callback
    })
    window.addEventListener('online', checkSession)
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener('online', checkSession)
    }
  }, [checkSession])

  useEffect(() => {
    if (!userId) return setRole(null)
    let live = true
    const fallback = cachedSurveyor() === userId ? 'surveyor' : null
    setRole(fallback)
    async function checkRole() {
      const { data, error } = await supabase.from('user_roles').select('role').eq('user_id', userId).maybeSingle()
      if (!live) return
      // A failed check is a network problem, not a verdict: keep what we had.
      if (error) return setRole((current) => current ?? 'error')
      const next = data?.role ?? 'pending'
      if (next === 'surveyor') localStorage.setItem(CACHE, userId)
      else localStorage.removeItem(CACHE)
      setRole(next)
    }
    checkRole()
    window.addEventListener('online', checkRole)
    return () => { live = false; window.removeEventListener('online', checkRole) }
  }, [userId])

  async function logout() {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) alert('Could not log out. Check your connection and try again.')
  }

  if (userId === undefined) return <main className="page narrow"><p>Loading FieldPulse AI…</p></main>
  if (!userId) return <Login />

  return (
    <>
      <header className="topbar">
        <strong>FieldPulse AI</strong>
        <div className="row">
          {role === 'surveyor' && <LanguageButton />}
          <button className="quiet" onClick={logout} disabled={recording}>{role === 'surveyor' ? t('logout') : 'Log out'}</button>
        </div>
      </header>
      {role === 'admin' && <Admin key={userId} userId={userId} />}
      {role === 'surveyor' && <Surveyor key={userId} userId={userId} onBusy={setRecording} />}
      {role === null && <main className="page narrow"><p>Checking your account…</p></main>}
      {role === 'pending' && (
        <main className="page narrow">
          <h1>Waiting for approval</h1>
          <p>An administrator needs to approve your account before you can record interviews.</p>
        </main>
      )}
      {role === 'error' && (
        <main className="page narrow">
          <h1>Could not check your account</h1>
          <p>Check your connection, then try again.</p>
          <button onClick={() => location.reload()}>Try again</button>
        </main>
      )}
    </>
  )
}
