import { usePwa } from '../lib/pwa.js'
import { t } from '../lib/i18n.js'

export default function UpdateBar({ hidden }) {
  const { update } = usePwa()
  if (!update || hidden) return null
  return <div className="updatebar" role="status">{t('updateReady')} <button onClick={update}>{t('update')}</button></div>
}
