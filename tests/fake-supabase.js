// A small in-memory stand-in for Supabase, enough to drive the real app in a browser.
import http from 'node:http'

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')

/** Browsers upload files wrapped in a form; this takes the file out. */
async function fileFrom(raw, type) {
  if (!type?.startsWith('multipart/')) return raw
  const form = await new Response(raw, { headers: { 'Content-Type': type } }).formData()
  const file = [...form.values()].find((v) => typeof v !== 'string')
  return Buffer.from(await file.arrayBuffer())
}

export function fakeSupabase() {
  const state = {
    users: [
      // One surveyor per browser scenario, so scenarios can run side by side.
      ...['online', 'offline', 'retry', 'crash', 'basic'].map((name, n) => ({
        user_id: `1111111${n}-0000-4000-8000-000000000000`, email: `${name}@x.test`, full_name: `Surveyor ${name}`, role: 'surveyor',
      })),
      { user_id: '22222222-0000-4000-8000-000000000000', email: 'admin@x.test', full_name: 'Asha Admin', role: 'admin' },
      { user_id: '33333333-0000-4000-8000-000000000000', email: 'new@x.test', full_name: 'New Person', role: 'pending' },
    ],
    interviews: [], questions: [{ position: 1, text_en: 'What is the main problem here?', text_te: 'ఇక్కడ ముఖ్యమైన సమస్య ఏమిటి?' },
      { position: 2, text_en: 'How long has it been like this?', text_te: null }], audio: new Map(), failUploadsFor: null,
  }
  const session = (u) => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    return {
      access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.user_id, exp })}.c2ln`,
      token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: u.user_id,
      user: { id: u.user_id, email: u.email, aud: 'authenticated', app_metadata: {}, user_metadata: {} },
    }
  }

  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const raw = Buffer.concat(chunks)
    const url = new URL(req.url, 'http://x')
    const path = url.pathname
    const send = (status, body) => {
      res.writeHead(status, {
        'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization',
        'Access-Control-Allow-Methods': '*', 'Content-Type': 'application/json',
      })
      res.end(body === undefined ? '' : JSON.stringify(body))
    }
    if (req.method === 'OPTIONS') return send(200)
    const body = req.headers['content-type']?.includes('json') && raw.length ? JSON.parse(raw) : null

    if (path === '/auth/v1/token') {
      const u = state.users.find((x) => x.email === body.email || x.user_id === body.refresh_token)
      return u ? send(200, session(u)) : send(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
    }
    if (path === '/auth/v1/logout') return send(204)
    if (path === '/auth/v1/recover') return send(200, {})

    const sub = JSON.parse(Buffer.from((req.headers.authorization ?? '').split('.')[1] ?? 'e30', 'base64url')).sub
    const me = state.users.find((u) => u.user_id === sub)
    if (path.startsWith('/storage/v1/object/sign/')) {
      if (req.method === 'POST') return send(200, { signedURL: `${path.slice('/storage/v1'.length)}?token=t` })
      const file = state.audio.get(path.split('/interview-audio/')[1])
      if (!file) return send(404, { message: 'not found' })
      res.writeHead(200, { 'Content-Type': path.endsWith('.wav') ? 'audio/wav' : 'audio/webm' })
      return res.end(file)
    }
    if (!me) return send(401, { message: 'no login' })
    if (path === '/auth/v1/user') {
      if (req.method === 'PUT') state.passwordChanged = Boolean(body.password)
      return send(200, session(me).user)
    }
    const visible = (rows, key) => (me.role === 'admin' ? rows : rows.filter((r) => r[key] === sub))

    if (path === '/rest/v1/user_roles') {
      const rows = visible(state.users, 'user_id')
      const eq = url.searchParams.get('user_id')
      return send(200, eq ? rows.filter((r) => `eq.${r.user_id}` === eq) : rows)
    }
    if (path === '/rest/v1/questions') {
      return state.questions ? send(200, state.questions) : send(404, { code: 'PGRST205', message: 'no such table' })
    }
    if (path === '/rest/v1/interviews' && req.method === 'GET') {
      const rows = visible(state.interviews, 'surveyor_id')
      const id = url.searchParams.get('id')
      return send(200, id ? rows.find((i) => `eq.${i.id}` === id) : rows)
    }
    if (path === '/rest/v1/interviews') {
      if (!state.interviews.some((i) => i.id === body.id)) {
        state.interviews.unshift({
          created_at: new Date().toISOString(), transcription_status: 'pending', transcript: null,
          ai_processing_approved: false, transcript_verified: false, audio_hash: null, ...body,
        })
      }
      return send(201)
    }
    if (path.startsWith('/storage/v1/object/')) {
      if (me.email === state.failUploadsFor) return send(500, { statusCode: '500', message: 'storage is down' })
      const name = path.split('/interview-audio/')[1]
      if (state.audio.has(name)) return send(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' })
      state.audio.set(name, await fileFrom(raw, req.headers['content-type']))
      return send(200, { Key: name, Id: '1' })
    }
    const row = state.interviews.find((i) => i.id === (body?.interview_id ?? body?.p_interview_id))
    switch (path) {
      case '/rest/v1/rpc/approve_ai_interview': row.ai_processing_approved = true; return send(200, true)
      case '/rest/v1/rpc/verify_interview_transcript':
        Object.assign(row, { transcript_verified: true, verified_transcript: body.p_verified_transcript, analysis: null }); return send(200, true)
      case '/rest/v1/rpc/save_questions':
        state.questions = body.p_questions.map((q, n) => ({ position: n + 1, ...q })); return send(200, true)
      case '/functions/v1/analyse-interview':
        row.analysis = {
          summary: 'Sample summary: the respondent says the village has no drinking water.',
          issues: [{ topic: 'water', detail: 'No drinking water supply.', urgent: true }],
        }
        return send(200, { success: true, analysis: row.analysis })
      case '/rest/v1/rpc/set_user_role':
        state.users.find((u) => u.user_id === body.p_user_id).role = body.p_role; return send(200, true)
      case '/functions/v1/check-duplicate-audio': row.audio_hash = 'h'; return send(200, { success: true })
      case '/functions/v1/transcribe-audio':
        Object.assign(row, { transcript: 'Sample transcript, not from the recording: నీళ్ళు లేవు', transcription_status: 'completed' }); return send(200, { success: true })
      case '/functions/v1/ask-fieldpulse': return send(200, { success: true, answer: 'Sample answer: Water shortage', total_interviews: 1 })
      case '/functions/v1/generate-summary': return send(404, { error: 'No verified interviews match these filters' })
    }
    send(404, { message: `not faked: ${path}` })
  })
  return { state, server }
}
