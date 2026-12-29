import { endpoint, HttpError, interviewId } from '../_shared/http.ts'

/** Fingerprints a recording and counts other interviews with identical audio. */
export const handler = endpoint(async ({ db, userId, role }, body) => {
  const id = interviewId(body)
  const { data: row, error } = await db.from('interviews')
    .select('surveyor_id, audio_path, audio_hash').eq('id', id).maybeSingle()
  if (error) throw error
  if (!row || (row.surveyor_id !== userId && role !== 'admin')) throw new HttpError(404, 'Interview not found')

  let hash = row.audio_hash
  if (!hash) {
    const { data: audio, error: downloadError } = await db.storage.from('interview-audio').download(row.audio_path)
    if (downloadError) throw downloadError
    const digest = await crypto.subtle.digest('SHA-256', await audio.arrayBuffer())
    hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
    const { error: saveError } = await db.from('interviews').update({ audio_hash: hash }).eq('id', id)
    if (saveError) throw saveError
  }

  const { count, error: countError } = await db.from('interviews')
    .select('id', { count: 'exact', head: true }).eq('audio_hash', hash).neq('id', id)
  if (countError) throw countError
  return { potential_duplicate: (count ?? 0) > 0, duplicate_count: count ?? 0 }
})
