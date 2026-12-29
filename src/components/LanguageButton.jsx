import { setLanguage, useLanguage } from '../lib/i18n.js'

export default function LanguageButton() {
  const lang = useLanguage()
  return lang === 'te'
    ? <button type="button" className="quiet" lang="en" onClick={() => setLanguage('en')}>English</button>
    : <button type="button" className="quiet" lang="te" onClick={() => setLanguage('te')}>తెలుగు</button>
}
