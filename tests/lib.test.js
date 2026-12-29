import test from 'node:test'
import assert from 'node:assert/strict'
import { clock, hashCounts, issueCounts, matches, perDay, qualityFlags, surveyorStats, toCsv } from '../src/lib/quality.js'

const row = (over) => ({
  duration_seconds: 90, latitude: 17.4, longitude: 78.5, gps_accuracy: 10,
  district: 'D', mandal: 'M', village: 'V', created_at: '2026-12-29T05:00:00Z', ...over,
})

test('quality flags at their limits', () => {
  assert.deepEqual(qualityFlags(row()), [])
  assert.deepEqual(qualityFlags(row({ duration_seconds: 29 })), ['Very short recording'])
  assert.deepEqual(qualityFlags(row({ duration_seconds: 59 })), ['Short recording'])
  assert.deepEqual(qualityFlags(row({ duration_seconds: 60, gps_accuracy: 101 })), ['Poor GPS accuracy'])
  assert.deepEqual(qualityFlags(row({ latitude: null })), ['Missing GPS'])
})

test('surveyor totals use the Indian date', () => {
  // 20:00 UTC on the 28th is already the 29th in India.
  const s = surveyorStats([row({ recorded_at: '2026-12-28T20:00:00Z' }), row({ latitude: null, village: 'W' })],
    Date.parse('2026-12-29T06:00:00Z'))
  assert.equal(s.today, 2)
  assert.equal(s.villages, 2)
  assert.equal(s.clearRate, 50)
  assert.deepEqual(s.gps, { good: 1, moderate: 0, poor: 0, missing: 1 })
  assert.equal(surveyorStats([]).clearRate, null)
})

test('CSV escapes quotes and disarms formulas, but leaves numbers alone', () => {
  assert.equal(toCsv([['=1+1', 'a"b', -5]]), '\uFEFF"\'=1+1","a""b","-5"')
})

test('clock and duplicate counts', () => {
  assert.equal(clock(3725), '01:02:05')
  assert.equal(hashCounts([{ audio_hash: 'x' }, { audio_hash: 'x' }, {}]).get('x'), 2)
})

test('issues count once per interview and skip rejected ones', () => {
  const said = (...topics) => ({ analysis: { summary: '', issues: topics.map((topic) => ({ topic, detail: '', urgent: topic === 'water' })) } })
  assert.deepEqual(issueCounts([
    row(said('water', 'water', 'roads')), row({ ...said('water'), village: 'W' }), row({ ...said('roads'), review_status: 'rejected' }), row(),
  ]), [{ topic: 'water', count: 2, urgent: 2, villages: 2 }, { topic: 'roads', count: 1, urgent: 0, villages: 1 }])
})

test('days follow the Indian date and include empty ones', () => {
  assert.deepEqual(perDay([row({ recorded_at: '2026-12-28T20:00:00Z' })], 3, Date.parse('2026-12-29T19:00:00Z')),
    [{ day: '2026-12-28', count: 0 }, { day: '2026-12-29', count: 1 }, { day: '2026-12-30', count: 0 }])
})

test('search needs every word, in any field', () => {
  const i = row({ village: 'Kotha', transcript: 'నీళ్ళు లేవు' })
  assert.ok(matches(i, 'Ana', 'kotha ana నీళ్ళు'))
  assert.ok(!matches(i, 'Ana', 'kotha ben'))
})
