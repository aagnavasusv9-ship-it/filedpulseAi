export const isNum = (v) => Number.isFinite(v)
export const hasGps = (i) => isNum(i.latitude) && isNum(i.longitude) && isNum(i.gps_accuracy) && i.gps_accuracy >= 0

export function qualityFlags(i) {
  const flags = []
  if (i.duration_seconds < 30) flags.push('Very short recording')
  else if (i.duration_seconds < 60) flags.push('Short recording')
  if (!hasGps(i)) flags.push('Missing GPS')
  else if (i.gps_accuracy > 100) flags.push('Poor GPS accuracy')
  return flags
}

const IST = { timeZone: 'Asia/Kolkata' }
export const istDay = (d) => new Date(d).toLocaleDateString('en-IN', IST)
export const istTime = (d) => new Date(d).toLocaleString('en-IN', { ...IST, dateStyle: 'medium', timeStyle: 'short' })
export const recordedAt = (i) => i.recorded_at ?? i.created_at
export const place = (i) => `${i.district}/${i.mandal}/${i.village}`

export function clock(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0')).join(':')
}

export function surveyorStats(interviews, now = Date.now()) {
  const count = (test) => interviews.filter(test).length
  const total = interviews.length
  const clear = count((i) => qualityFlags(i).length === 0)
  const seconds = interviews.reduce((sum, i) => sum + i.duration_seconds, 0)
  return {
    total,
    today: count((i) => istDay(recordedAt(i)) === istDay(now)),
    villages: new Set(interviews.map(place)).size,
    gps: {
      good: count((i) => hasGps(i) && i.gps_accuracy <= 50),
      moderate: count((i) => hasGps(i) && i.gps_accuracy > 50 && i.gps_accuracy <= 100),
      poor: count((i) => hasGps(i) && i.gps_accuracy > 100),
      missing: count((i) => !hasGps(i)),
    },
    short: count((i) => i.duration_seconds < 60),
    review: total - clear,
    clearRate: total ? Math.round((clear / total) * 100) : null,
    average: total ? Math.round(seconds / total) : 0,
    last: total ? interviews.reduce((a, b) => (a.created_at > b.created_at ? a : b)).created_at : null,
  }
}

export function hashCounts(interviews) {
  const counts = new Map()
  for (const i of interviews) if (i.audio_hash) counts.set(i.audio_hash, (counts.get(i.audio_hash) ?? 0) + 1)
  return counts
}

export function toCsv(rows) {
  const cell = (value) => {
    let text = String(value ?? '')
    // Stops spreadsheets from running typed text as a formula.
    if (typeof value === 'string' && /^\s*[=+\-@]|^[\t\r\n]/.test(text)) text = `'${text}`
    return `"${text.replaceAll('"', '""')}"`
  }
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

// Must match TOPICS in supabase/functions/analyse-interview/handler.ts
export const TOPICS = {
  water: 'Water', roads: 'Roads', electricity: 'Electricity', health: 'Health', education: 'Education',
  jobs: 'Jobs', farming: 'Farming', housing: 'Housing', sanitation: 'Sanitation', welfare: 'Welfare schemes',
  safety: 'Safety', other: 'Other',
}
export const topicsOf = (i) => [...new Set((i.analysis?.issues ?? []).map((x) => x.topic))]

/** Interviews and villages per topic, most common first. Rejected interviews do not count. */
export function issueCounts(interviews) {
  const found = new Map()
  for (const i of interviews) {
    if (i.review_status === 'rejected') continue
    for (const topic of topicsOf(i)) {
      const entry = found.get(topic) ?? { topic, count: 0, urgent: 0, villages: new Set() }
      entry.count++
      if (i.analysis.issues.some((x) => x.topic === topic && x.urgent)) entry.urgent++
      entry.villages.add(place(i))
      found.set(topic, entry)
    }
  }
  return [...found.values()].map((e) => ({ ...e, villages: e.villages.size }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic))
}

// en-CA writes dates as 2026-12-31, which sorts and compares correctly.
export const istDate = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

/** Interviews on each of the last `days` days in India, oldest first, empty days included. */
export function perDay(interviews, days = 14, now = Date.now()) {
  const counts = new Map()
  for (const i of interviews) {
    const day = istDate(recordedAt(i))
    counts.set(day, (counts.get(day) ?? 0) + 1)
  }
  return Array.from({ length: days }, (_, n) => {
    const day = istDate(now - (days - 1 - n) * 86400_000)
    return { day, count: counts.get(day) ?? 0 }
  })
}

export function matches(i, surveyor, search) {
  const text = [i.id, i.village, i.mandal, i.district, surveyor, i.verified_transcript || i.transcript, i.analysis?.summary]
    .join(' ').toLowerCase()
  return search.toLowerCase().split(/\s+/).every((word) => text.includes(word))
}
