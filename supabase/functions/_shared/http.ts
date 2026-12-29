import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.121.0'

export class HttpError extends Error {
  constructor(public status: number, message: string, public googleStatus?: string) {
    super(message)
  }
}

export interface Caller {
  db: SupabaseClient // full access: check permissions before using it
  userId: string
  role: string
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

function serverKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS')
  const key = (keys && JSON.parse(keys).default) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!key) throw new Error('Supabase server key is missing')
  return key
}

async function identify(req: Request): Promise<Caller> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) throw new HttpError(401, 'Please login first')
  const db = createClient(Deno.env.get('SUPABASE_URL')!, serverKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Please login first')
  const { data: row, error: roleError } = await db
    .from('user_roles').select('role').eq('user_id', data.user.id).maybeSingle()
  if (roleError) throw roleError
  return { db, userId: data.user.id, role: row?.role ?? 'pending' }
}

type Body = Record<string, unknown>

/** Handles CORS, login and errors around a function's own logic. */
export function endpoint(run: (caller: Caller, body: Body) => Promise<Body>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    try {
      const caller = await identify(req)
      const body = await req.json().catch(() => null)
      if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid request')
      return json({ success: true, ...(await run(caller, body as Body)) })
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, googleStatus: e.googleStatus }, e.status)
      console.error(e)
      return json({ error: 'Something went wrong on the server' }, 500)
    }
  }
}

export function requireAdmin(caller: Caller) {
  if (caller.role !== 'admin') throw new HttpError(403, 'Administrator access required')
}

export function interviewId(body: Body): string {
  const id = body.interview_id
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Invalid interview ID')
  return id
}
