import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const configured = Boolean(url && key)
export const supabase = configured ? createClient(url, key) : null

/** Calls a server function and turns its error reply into a readable Error. */
export async function callFunction(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    const reply = await error.context?.json?.().catch(() => null)
    const google = reply?.googleStatus ? ` (Google status: ${reply.googleStatus})` : ''
    throw new Error((reply?.error || error.message) + google)
  }
  if (!data?.success) throw new Error(data?.error || 'The request failed')
  return data
}

export async function callRpc(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  if (data !== true) throw new Error('The change was not saved')
}

/** Reads one interview again after a change, instead of the whole list. */
export async function fetchInterview(id) {
  const { data, error } = await supabase.from('interviews').select('*').eq('id', id).single()
  if (error) throw error
  return data
}

/** Reads every row. Supabase returns at most 1,000 per request. */
export async function fetchAllInterviews(surveyorId) {
  const PAGE = 1000
  const rows = []
  for (;;) {
    let query = supabase.from('interviews').select('*')
    if (surveyorId) query = query.eq('surveyor_id', surveyorId)
    const { data, error } = await query
      .order('created_at', { ascending: false }).order('id')
      .range(rows.length, rows.length + PAGE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}
