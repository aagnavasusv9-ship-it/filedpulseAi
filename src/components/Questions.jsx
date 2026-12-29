import { useState } from 'react'
import { t, useLanguage } from '../lib/i18n.js'

/** One question at a time. `onAsk` is called the first time each one is reached. */
export default function Questions({ questions, onAsk }) {
  const lang = useLanguage()
  const [at, setAt] = useState(0)
  const [reached, setReached] = useState(0)
  const q = questions[Math.min(at, questions.length - 1)] // the list may refresh meanwhile

  function next() {
    const n = at + 1
    setAt(n)
    if (n > reached) { setReached(n); onAsk(questions[n]) }
  }

  return (
    <div className="card question">
      <p className="muted small">{t('question', { n: at + 1, total: questions.length })}</p>
      <p className="ask" aria-live="polite">{(lang === 'te' && q.text_te) || q.text_en}</p>
      <div className="row">
        <button type="button" className="quiet" disabled={at === 0} onClick={() => setAt(at - 1)}>{t('back')}</button>
        <button type="button" className="grow" disabled={at >= questions.length - 1} onClick={next}>{t('nextQuestion')}</button>
      </div>
    </div>
  )
}
