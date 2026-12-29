import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App.jsx'
import { configured } from './lib/supabase.js'
import './styles.css'

// Dropped from real builds, which always ask people to log in.
const Demo = import.meta.env.MODE === 'demo' ? lazy(() => import('./pages/Demo.jsx')) : null

// New versions wait until the app is next closed, so an update can never
// reload the page in the middle of a recording.
registerSW()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {Demo ? <Suspense><Demo /></Suspense> : configured ? <App /> : (
      <main className="page narrow">
        <h1>FieldPulse AI</h1>
        <p className="notice error">
          Not connected yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
          to the .env file, then restart the app.
        </p>
      </main>
    )}
  </StrictMode>,
)
