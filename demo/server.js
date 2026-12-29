// `npm run demo`: the app with sample data and no login. Everything lives in
// memory on this PC. It never connects to Supabase or Gemini.
import { fakeSupabase } from '../tests/fake-supabase.js'

/** A soft tone, so sample interviews have something to play and jump around in. */
function tone() {
  const rate = 8000
  const size = rate * 75
  const wav = Buffer.alloc(44 + size)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + size, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34)
  wav.write('data', 36); wav.writeUInt32LE(size, 40)
  for (let i = 0; i < size; i++) wav[44 + i] = 128 + 20 * Math.sin((i / rate) * 440 * 2 * Math.PI)
  return wav
}

export async function startDemo() {
  const { state, server } = fakeSupabase()
  const person = (n, name, role) => ({
    user_id: `${n}0000000-0000-4000-8000-000000000000`, email: `${role}${n}@demo.test`, full_name: name, role,
  })
  state.users = [
    person(1, 'Demo Surveyor', 'surveyor'), person(2, 'Demo Admin', 'admin'),
    person(3, 'Second Surveyor', 'surveyor'), person(4, 'New Person', 'pending'),
  ]
  const samples = [
    // surveyor, district, mandal, village, seconds, GPS accuracy, hours ago, fingerprint
    [0, 'Warangal', 'Parkal', 'Sample Village A', 184, 12, 2, 'a'],
    [0, 'Warangal', 'Parkal', 'Sample Village B', 42, 65, 5, 'b'],
    [2, 'Khammam', 'Wyra', 'Sample Village C', 240, 180, 26, 'c'],
    [2, 'Khammam', 'Wyra', 'Sample Village D', 240, null, 27, 'c'],
  ]
  state.interviews = samples.map(([who, district, mandal, village, duration_seconds, gps_accuracy, hours, audio_hash], n) => {
    const at = new Date(Date.now() - hours * 3600_000).toISOString()
    const audio_path = `sample-${n}.wav`
    state.audio.set(audio_path, tone())
    return {
      id: `d000000${n}-0000-4000-8000-000000000000`, surveyor_id: state.users[who].user_id,
      district, mandal, village, duration_seconds, gps_accuracy, audio_hash, audio_path,
      latitude: gps_accuracy ? 17.9 : null, longitude: gps_accuracy ? 79.6 : null,
      created_at: at, recorded_at: at, consent_given: true, ai_consent_given: true, is_test_record: true,
      ai_processing_approved: false, transcription_status: 'pending', transcript: null, transcript_verified: false, review_status: 'new',
    }
  })
  const issues = (n, summary, ...list) => Object.assign(state.interviews[n], {
    ai_processing_approved: true, transcription_status: 'completed', transcript: `Sample transcript. ${summary}`,
    verified_transcript: `Sample transcript. ${summary}`, transcript_verified: true,
    analysis: { summary: `Sample: ${summary}`, issues: list.map(([topic, detail, urgent = false]) => ({ topic, detail, urgent })) },
  })
  issues(0, 'Water comes once in three days and the school road is broken.',
    ['water', 'Drinking water comes once in three days.'], ['roads', 'The road to the school is broken.'])
  issues(2, 'The well water makes children ill and power fails daily.',
    ['water', 'Well water is making children ill.', true], ['electricity', 'Power fails every day.'])
  state.interviews[0].question_marks = [{ q: 'What is the main problem here?', at: 0 }, { q: 'How long has it been like this?', at: 62 }]
  Object.assign(state.interviews[1], { review_status: 'rejected', review_note: 'Sample: too short, please ask all the questions.' })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  server.unref()
  return `http://127.0.0.1:${server.address().port}`
}
