import { HttpError } from './http.ts'

type Part = { text: string } | { inlineData: { mimeType: string; data: string } }

// Used when the main model is overloaded, which happens at busy times.
const BACKUP_MODEL = 'gemini-flash-lite-latest'

export async function askGemini(system: string, parts: Part[], jsonSchema?: unknown): Promise<string> {
  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) throw new HttpError(500, 'GEMINI_API_KEY is not set on the server')
  const model = Deno.env.get('GEMINI_MODEL') || 'gemini-flash-latest'

  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts }],
    ...(jsonSchema ? { generationConfig: { responseMimeType: 'application/json', responseSchema: jsonSchema } } : {}),
  })
  // Long recordings need longer; Supabase stops a function after 150 seconds.
  const timeout = parts.some((p) => 'inlineData' in p) ? 70_000 : 20_000

  let { status, data } = await request(model, key, body, timeout)
  if (status >= 500 && model !== BACKUP_MODEL) {
    console.warn(`${model} unavailable (${status}), using ${BACKUP_MODEL}`)
    ;({ status, data } = await request(BACKUP_MODEL, key, body, timeout))
  }
  if (status !== 200) {
    console.error('Gemini error', status, data?.error?.message)
    const message = status >= 500 ? 'The AI service is busy. Try again in a few minutes' : 'The AI service returned an error'
    throw new HttpError(502, message, data?.error?.status ?? String(status))
  }
  const candidate = data?.candidates?.[0]
  const text = (candidate?.content?.parts ?? [])
    .filter((p: { thought?: boolean }) => !p.thought)
    .map((p: { text?: string }) => p.text ?? '').join('').trim()
  // A cut-off answer must not be saved as if it were complete.
  if (!text || (candidate.finishReason && candidate.finishReason !== 'STOP')) {
    throw new HttpError(502, 'The AI service gave no complete answer', candidate?.finishReason)
  }
  return text
}

async function request(model: string, key: string, body: string, timeout: number) {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body,
        signal: AbortSignal.timeout(timeout),
      },
    )
    return { status: res.status, data: await res.json().catch(() => null) }
  } catch (e) {
    console.error('Gemini request failed', e)
    return { status: 504, data: null }
  }
}
