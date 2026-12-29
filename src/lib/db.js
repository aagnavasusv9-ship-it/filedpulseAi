// On-device storage. `interviews` keeps the name and shape used by version 0.2,
// so recordings already waiting on a surveyor's phone still upload.
// `drafts` holds pieces of the recording in progress, in case the page dies.
let opening

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('FieldPulse', 2)
    req.onupgradeneeded = () => {
      const names = req.result.objectStoreNames
      if (!names.contains('interviews')) req.result.createObjectStore('interviews', { keyPath: 'id' })
      if (!names.contains('drafts')) req.result.createObjectStore('drafts', { keyPath: ['id', 'seq'] })
    }
    req.onsuccess = () => {
      req.result.onversionchange = () => { req.result.close(); opening = undefined }
      req.result.onclose = () => { opening = undefined }
      resolve(req.result)
    }
    req.onerror = () => { opening = undefined; reject(req.error) }
  })
  return opening
}

async function run(stores, mode, work) {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode)
    const req = work(tx)
    tx.oncomplete = () => resolve(req?.result)
    tx.onabort = () => reject(tx.error)
  })
}

const draftRange = (id) => IDBKeyRange.bound([id, 0], [id, Infinity])

/** Saves an interview and drops its draft in one step, so neither can be lost. */
export const saveInterview = (interview) =>
  run(['interviews', 'drafts'], 'readwrite', (tx) => {
    tx.objectStore('interviews').put(interview)
    tx.objectStore('drafts').delete(draftRange(interview.id))
  })

export async function localInterviews(surveyorId) {
  const all = await run(['interviews'], 'readonly', (tx) => tx.objectStore('interviews').getAll())
  return all.filter((i) => i.surveyor_id === surveyorId)
}

export const saveDraftPiece = (piece) =>
  run(['drafts'], 'readwrite', (tx) => { tx.objectStore('drafts').put(piece) })

export const deleteDraft = (id) =>
  run(['drafts'], 'readwrite', (tx) => { tx.objectStore('drafts').delete(draftRange(id)) })

const ABANDONED_AFTER_MS = 30_000

/** Rebuilds recordings that were cut off by a crash, a closed tab or a dead battery. */
export async function recoverDrafts(surveyorId) {
  const pieces = await run(['drafts'], 'readonly', (tx) => tx.objectStore('drafts').getAll())
  const groups = Map.groupBy(pieces.filter((p) => p.meta.surveyor_id === surveyorId), (p) => p.id)
  let recovered = 0
  for (const group of groups.values()) {
    const last = group.at(-1)
    // Still being written, perhaps by another tab.
    if (Date.now() - last.savedAt < ABANDONED_AFTER_MS) continue
    await saveInterview({
      ...last.meta,
      duration: Math.max(1, last.seconds),
      synced: false,
      audio: new Blob(group.map((p) => p.blob), { type: last.blob.type }),
    })
    recovered++
  }
  return recovered
}
