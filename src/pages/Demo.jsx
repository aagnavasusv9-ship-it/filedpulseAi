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

  const account = (
    <>
      {view === 'surveyor1' && <LanguageButton />}
      <button className="link" disabled={busy} onClick={() => setView(view === 'admin2' ? 'surveyor1' : 'admin2')}>
        {view === 'admin2' ? 'Switch to surveyor' : 'Switch to admin'}
      </button>
    </>
  )
  return (
    <>
      <p className="demobar">Demo with sample data. Nothing reaches Supabase or Gemini.</p>
      {userId && (view === 'admin2' ? <Admin userId={userId} account={account} /> : <Surveyor userId={userId} onBusy={setBusy} account={account} />)}
    </>
  )
}
