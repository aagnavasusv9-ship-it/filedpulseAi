// Runs the server functions against a stand-in for Supabase and Gemini.
import { handler as duplicates } from '../supabase/functions/check-duplicate-audio/handler.ts'
import { handler as transcribe } from '../supabase/functions/transcribe-audio/handler.ts'
import { handler as summarise } from '../supabase/functions/generate-summary/handler.ts'
import { handler as ask } from '../supabase/functions/ask-fieldpulse/handler.ts'

import { handler as analyse } from '../supabase/functions/analyse-interview/handler.ts'

const ID = '00000000-0000-4000-8000-000000000001'
Deno.env.set('SUPABASE_URL', 'https://db.test')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'server-key')
Deno.env.set('GEMINI_API_KEY', 'gemini-key')
Deno.env.delete('SUPABASE_SECRET_KEYS')

interface World { role?: string; row?: unknown; list?: unknown[]; count?: number; gemini?: () => Response }
const ok = (b: unknown, headers = {}) => new Response(JSON.stringify(b), { headers: { 'Content-Type': 'application/json', ...headers } })
const says = (text: string, finishReason = 'STOP') => () => ok({ candidates: [{ content: { parts: [{ text }] }, finishReason }] })

async function call(handler: (r: Request) => Promise<Response>, body: unknown, world: World, token: string | null = 'user') {
  const log: { method: string; url: URL; body: any }[] = []
  const real = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    const text = await req.text()
    log.push({ method: req.method, url, body: text ? JSON.parse(text) : null })
    if (url.host === 'generativelanguage.googleapis.com') return (world.gemini ?? says('hello'))()
    if (url.pathname === '/auth/v1/user') return ok({ id: 'user-1' })
    if (url.pathname.startsWith('/storage/')) return new Response('abc')
    if (url.pathname === '/rest/v1/user_roles') return ok([{ role: world.role ?? 'admin' }])
    if (req.method === 'HEAD') return new Response(null, { headers: { 'content-range': `*/${world.count ?? 0}` } })
    if (req.method === 'PATCH' && !url.searchParams.has('select')) return new Response(null, { status: 204 })
    return ok(world.list ?? (world.row ? [world.row] : []))
  }) as typeof fetch
  try {
    const res = await handler(new Request('https://fn.test', {
      method: 'POST', body: JSON.stringify(body), headers: token ? { Authorization: `Bearer ${token}` } : {},
    }))
    return { status: res.status, body: await res.json(), log }
  } finally {
    globalThis.fetch = real
  }
}
const eq = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`)
}
const saved = (log: { method: string; body: any }[]) => log.filter((l) => l.method === 'PATCH').map((l) => l.body)
const opts = { sanitizeOps: false, sanitizeResources: false }

Deno.test('login and admin role are required', opts, async () => {
  eq((await call(transcribe, { interview_id: ID }, {}, null)).status, 401)
  for (const fn of [transcribe, summarise, ask, analyse]) {
    const r = await call(fn, { interview_id: ID, question: 'q' }, { role: 'surveyor' })
    eq(r.status, 403)
    eq(r.log.some((l) => l.url.host.includes('google')), false)
  }
})

Deno.test('fingerprints audio, for its owner only', opts, async () => {
  const row = { surveyor_id: 'user-1', audio_path: 'user-1/a.webm', audio_hash: null }
  const r = await call(duplicates, { interview_id: ID }, { role: 'surveyor', row, count: 2 })
  eq(r.body, { success: true, potential_duplicate: true, duplicate_count: 2 })
  eq(saved(r.log), [{ audio_hash: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' }])
  eq((await call(duplicates, { interview_id: ID }, { role: 'surveyor', row: { ...row, surveyor_id: 'other' } })).status, 404)
})

Deno.test('transcribes only approved test interviews with consent', opts, async () => {
  const r = await call(transcribe, { interview_id: ID }, { row: { audio_path: 'user-1/a.m4a' } })
  eq(r.body, { success: true, transcript: 'hello' })
  const claim = r.log.find((l) => l.method === 'PATCH')!.url.searchParams
  for (const gate of ['is_test_record', 'consent_given', 'ai_consent_given', 'ai_processing_approved']) eq(claim.get(gate), 'eq.true')
  eq(saved(r.log).at(-1), { transcript: 'hello', transcription_status: 'completed' })
  const sent = r.log.find((l) => l.url.host.includes('google'))!.body
  eq(sent.contents[0].parts[0], { inlineData: { mimeType: 'audio/m4a', data: 'YWJj' } })
  eq((await call(transcribe, { interview_id: ID }, {})).status, 409)
})

Deno.test('a failed or cut-off transcription is marked failed, not saved', opts, async () => {
  const row = { audio_path: 'user-1/a.webm' }
  const quota = () => new Response(JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED' } }), { status: 429 })
  for (const [gemini, status] of [[quota, 'RESOURCE_EXHAUSTED'], [says('half', 'MAX_TOKENS'), 'MAX_TOKENS']] as const) {
    const r = await call(transcribe, { interview_id: ID }, { row, gemini })
    eq([r.status, r.body.googleStatus], [502, status])
    eq(saved(r.log).at(-1), { transcription_status: 'failed' })
  }
})

Deno.test('switches to the backup model only when the main one is down', opts, async () => {
  const list = [{ verified_transcript: 'No water' }]
  let calls = 0
  const busyOnce = () => (calls++ ? says('from backup')() : new Response('{}', { status: 503 }))
  const r = await call(ask, { question: 'Why?' }, { list, gemini: busyOnce })
  eq(r.body.answer, 'from backup')
  eq(r.log.filter((l) => l.url.host.includes('google')).map((l) => l.url.pathname.split('/').at(-1)),
    ['gemini-flash-latest:generateContent', 'gemini-flash-lite-latest:generateContent'])

  calls = 0
  const badKey = () => (calls++, new Response('{}', { status: 400 }))
  eq((await call(ask, { question: 'Why?' }, { list, gemini: badKey })).status, 502)
  eq(calls, 1)
})

Deno.test('finds issues in verified transcripts and keeps topics countable', opts, async () => {
  const row = { verified_transcript: 'No water', transcript_verified_at: '2026-12-29T00:00:00Z', id: ID }
  const reply = { summary: 'Needs water', issues: [{ topic: 'water', detail: 'No supply', urgent: true }, { topic: 'made-up', detail: 'x' }] }
  const r = await call(analyse, { interview_id: ID }, { row, gemini: says(JSON.stringify(reply)) })
  eq(r.body.analysis.issues.map((i: { topic: string }) => i.topic), ['water', 'other'])
  eq(saved(r.log), [{ analysis: r.body.analysis }])
  const gates = r.log.find((l) => l.url.pathname === '/rest/v1/interviews')!.url.searchParams
  eq([gates.get('transcript_verified'), gates.get('is_test_record')], ['eq.true', 'eq.true'])
  eq((await call(analyse, { interview_id: ID }, { row, gemini: says('not json') })).status, 502)
  eq((await call(analyse, { interview_id: ID }, {})).status, 409)
})

Deno.test('summary and answers use verified test interviews and the filters', opts, async () => {
  const list = [{ id: ID, district: 'D', mandal: 'M', village: 'V', verified_transcript: 'No water' }]
  const s = await call(summarise, { district: 'D' }, { list })
  eq(s.body, { success: true, summary: 'hello', total_interviews: 1 })
  const q = s.log.find((l) => l.url.pathname === '/rest/v1/interviews')!.url.searchParams
  eq([q.get('district'), q.get('transcript_verified'), q.get('is_test_record')], ['eq.D', 'eq.true', 'eq.true'])
  eq((await call(ask, { question: 'Why?' }, { list })).body.answer, 'hello')
  eq((await call(ask, { question: 'x'.repeat(501) }, { list })).status, 400)
  eq((await call(summarise, {}, { list: [] })).status, 404)
})
