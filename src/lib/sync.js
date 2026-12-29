import { supabase, callFunction } from './supabase.js'
import { localInterviews, saveInterview } from './db.js'

const extension = (type) => (type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm')

async function upload(item) {
  if (!item.consent || !item.audio?.size) throw new Error('Consent and audio are required')
  const type = item.audio.type.split(';')[0] || 'audio/webm'
  const path = `${item.surveyor_id}/${item.id}.${extension(type)}`

  const { error: audioError } = await supabase.storage.from('interview-audio')
    .upload(path, item.audio, { contentType: type, upsert: false })
  // "Already exists" means an earlier attempt got this far; carry on from there.
  const exists = audioError && (String(audioError.statusCode) === '409' || /already exists/i.test(audioError.message))
  if (audioError && !exists) throw audioError

  const { error } = await supabase.from('interviews').upsert({
    id: item.id,
    surveyor_id: item.surveyor_id,
    district: item.district,
    mandal: item.mandal,
    village: item.village,
    duration_seconds: Math.max(1, item.duration),
    recorded_at: new Date(item.date).toISOString(),
    consent_given: item.consent,
    ai_consent_given: item.aiConsent === true,
    is_test_record: item.isTest === true,
    audio_path: path,
    latitude: item.gps?.latitude ?? null,
    longitude: item.gps?.longitude ?? null,
    gps_accuracy: item.gps?.accuracy ?? null,
    // Left out when empty: databases without the questions add-on lack this field.
    ...(item.marks?.length ? { question_marks: item.marks } : {}),
  }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw error

  // Not essential: an admin can fingerprint it later.
  callFunction('check-duplicate-audio', { interview_id: item.id })
    .catch((e) => console.warn('Fingerprint pending:', e))
  return path
}

let running = null

/**
 * Uploads everything waiting on this device. One bad interview does not hold
 * up the others. Returns { sent, failed, error, needsLogin }.
 */
export function syncPending(userId) {
  running ??= (async () => {
    const result = { sent: 0, failed: 0, error: null }
    const { data } = await supabase.auth.getSession()
    if (data.session?.user.id !== userId) return { ...result, needsLogin: true }
    for (const item of await localInterviews(userId)) {
      if (item.synced !== false) continue
      try {
        const audio_path = await upload(item)
        // The recording is safe in the cloud, so it need not stay on the phone.
        const { audio, ...rest } = item
        await saveInterview({ ...rest, audio_path, synced: true })
        result.sent++
      } catch (e) {
        console.error('Upload failed:', item.id, e)
        result.failed++
        result.error = e.message
      }
    }
    return result
  })().finally(() => { running = null })
  return running
}
