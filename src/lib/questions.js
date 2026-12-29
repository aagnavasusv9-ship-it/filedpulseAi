import { supabase } from './supabase.js'

const CACHE = 'fieldpulse_questions'

/**
 * The question list, or null when this Supabase project does not have the
 * questions, reviews and issues add-on yet (the second migration).
 */
export async function loadQuestions() {
  const { data, error } = await supabase.from('questions').select('*').order('position')
  if (!error) {
    localStorage.setItem(CACHE, JSON.stringify(data))
    return data
  }
  if (['PGRST205', '42P01'].includes(error.code)) {
    localStorage.removeItem(CACHE)
    return null
  }
  throw error
}

export const cachedQuestions = () => JSON.parse(localStorage.getItem(CACHE) ?? '[]')
