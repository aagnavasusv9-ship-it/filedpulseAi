import { useState } from 'react'
import { install, isApple, isStandalone, usePwa } from '../lib/pwa.js'
import { t } from '../lib/i18n.js'

/** Offers to install the app, on phones and computers that allow it. */
export default function InstallButton() {
  const { prompt } = usePwa()
  const [help, setHelp] = useState(false)
  if (isStandalone() || (!prompt && !isApple())) return null
  return (
    <>
      <button type="button" className="link" onClick={() => (prompt ? install() : setHelp(!help))}>{t('install')}</button>
      {help && <p className="note">{t('installApple')}</p>}
    </>
  )
}
