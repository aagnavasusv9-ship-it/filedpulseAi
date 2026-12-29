import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { configured } from './lib/supabase.js'
import { startPwa } from './lib/pwa.js'
import './styles.css'

// Dropped from real builds, which always ask people to log in.
const Demo = import.meta.env.MODE === 'demo' ? lazy(() => import('./pages/Demo.jsx')) : null

startPwa()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      {Demo ? <Suspense><Demo /></Suspense> : configured ? <App /> : (
        <main className="plain">
          <h1>Not connected yet</h1>
          <p>Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to the .env file, then restart the app.</p>
        </main>
      )}
    </ErrorBoundary>
  </StrictMode>,
)
