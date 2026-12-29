import { useState } from 'react'
import { callFunction } from '../lib/supabase.js'

export default function AiPanel({ filters }) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  async function run(kind, name, body) {
    setBusy(kind)
    setError('')
    setResult(null)
    try {
      const data = await callFunction(name, { ...body, ...filters })
      setResult({ title: kind === 'ask' ? body.question : 'Public issues', text: data.answer ?? data.summary, count: data.total_interviews })
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="narrow stack">
      <p className="muted">Uses verified transcripts of practice interviews only, for the places chosen above. AI can be wrong, so check it against the interviews.</p>
      <button disabled={!!busy} onClick={() => run('summary', 'generate-summary', {})}>
        {busy === 'summary' ? 'Summarising…' : 'Summarise public issues'}
      </button>
      <form onSubmit={(e) => { e.preventDefault(); run('ask', 'ask-fieldpulse', { question: question.trim() }) }}>
        <label>Ask a question in Telugu or English
          <textarea rows={3} maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} />
        </label>
        <button disabled={!!busy || !question.trim()}>{busy === 'ask' ? 'Thinking…' : 'Ask'}</button>
      </form>
      {error && <p className="note bad" role="alert">{error}</p>}
      {result && (
        <section>
          <h3>{result.title}</h3>
          <p className="transcript">{result.text}</p>
          <p className="muted">Based on {result.count} interview(s).</p>
        </section>
      )}
    </div>
  )
}
