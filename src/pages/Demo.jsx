import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import LanguageButton from '../components/LanguageButton.jsx'
import Surveyor from './Surveyor.jsx'
import Admin from './Admin.jsx'

/** Sample data and no login. Only `npm run demo` shows this; see demo/server.js. */
export default function Demo() {
  const [view, setView] = useState('surveyor1')
  const [userId, setUserId] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    setUserId(null)
    supabase.auth.signInWithPassword({ email: `${view}@demo.test`, password: 'demo' })
      .then(({ data }) => { if (live) setUserId(data.user?.id ?? null) })
    return () => { live = false }
  }, [view])

  return (
    <>
      <header className="topbar">
        <strong>FieldPulse AI demo</strong>
        <div className="row">
          {view === 'surveyor1' && <LanguageButton />}
          <button className="quiet" aria-pressed={view === 'surveyor1'} disabled={busy} onClick={() => setView('surveyor1')}>Surveyor</button>
          <button className="quiet" aria-pressed={view === 'admin2'} disabled={busy} onClick={() => setView('admin2')}>Admin</button>
        </div>
      </header>
      <main className="page"><p className="notice">Sample data, no login. Nothing goes to Supabase or Gemini, and changes are lost when the demo stops.</p></main>
      {userId && (view === 'admin2' ? <Admin userId={userId} /> : <Surveyor userId={userId} onBusy={setBusy} />)}
    </>
  )
}
