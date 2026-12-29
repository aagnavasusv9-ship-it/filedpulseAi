import { useState } from 'react'
import { callRpc } from '../lib/supabase.js'

const BLANK = { text_en: '', text_te: '' }

export default function QuestionEditor({ questions, onSaved }) {
  const [list, setList] = useState(() => (questions.length ? questions : [BLANK]).map((q, key) => ({ ...q, text_te: q.text_te ?? '', key })))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const update = (next) => { setList(next); setMessage('') }
  const edit = (n, patch) => update(list.map((q, i) => (i === n ? { ...q, ...patch } : q)))
  const move = (n, by) => {
    const next = [...list]
    next.splice(n + by, 0, next.splice(n, 1)[0])
    update(next)
  }

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await callRpc('save_questions', { p_questions: list.map(({ text_en, text_te }) => ({ text_en, text_te })) })
      setMessage('Saved. Surveyors get the new list next time they open the app online.')
      onSaved()
    } catch (err) {
      setMessage(`Not saved: ${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="narrow stack" onSubmit={save}>
      <p className="muted">Surveyors see these one at a time while recording. The app notes when each is asked, so you can jump to the answer.</p>
      {list.map((q, n) => (
        <fieldset className="questionrow" key={q.key}>
          <legend>Question {n + 1}</legend>
          <label>English<input required maxLength={300} value={q.text_en} onChange={(e) => edit(n, { text_en: e.target.value })} /></label>
          <label>Telugu (optional)<input lang="te" maxLength={300} value={q.text_te} onChange={(e) => edit(n, { text_te: e.target.value })} /></label>
          <div className="row">
            <button type="button" className="quiet" disabled={n === 0} onClick={() => move(n, -1)}>Move up</button>
            <button type="button" className="quiet" disabled={n === list.length - 1} onClick={() => move(n, 1)}>Move down</button>
            <button type="button" className="quiet" onClick={() => update(list.filter((_, i) => i !== n))}>Remove</button>
          </div>
        </fieldset>
      ))}
      <div className="row">
        <button type="button" className="quiet" disabled={list.length >= 50}
          onClick={() => update([...list, { ...BLANK, key: Math.max(-1, ...list.map((q) => q.key)) + 1 }])}>Add question</button>
        <button disabled={busy}>{busy ? 'Saving…' : 'Save questions'}</button>
      </div>
      {message && <p className="note" role="status">{message}</p>}
    </form>
  )
}
