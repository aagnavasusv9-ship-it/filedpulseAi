import type { Caller } from './http.ts'
import { HttpError } from './http.ts'

const MAX_INTERVIEWS = 300

/** Verified transcripts of approved test interviews, newest first. */
export async function verifiedTranscripts({ db }: Caller, body: Record<string, unknown>) {
  let query = db.from('interviews')
    .select('id, district, mandal, village, verified_transcript')
    .eq('is_test_record', true) // testing phase: see the privacy policy, section 6
    .eq('consent_given', true)
    .eq('ai_consent_given', true)
    .eq('ai_processing_approved', true)
    .eq('transcript_verified', true)
  for (const field of ['district', 'mandal', 'village']) {
    const value = body[field]
    if (typeof value === 'string' && value) query = query.eq(field, value)
  }
  const { data, error } = await query.order('created_at', { ascending: false }).limit(MAX_INTERVIEWS)
  if (error) throw error
  if (!data.length) throw new HttpError(404, 'No verified interviews match these filters')
  return {
    count: data.length,
    text: JSON.stringify(data.map((r, i) => ({
      interview: i + 1, assembly_constituency: r.district, mandal: r.mandal, village: r.village,
      transcript: r.verified_transcript,
    }))),
  }
}
