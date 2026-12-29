// Drives the built app in Edge or Chrome with a fake microphone and location.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'
import { fakeSupabase } from './fake-supabase.js'

const { state, server } = fakeSupabase()
const csp = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').match(/Content-Security-Policy: (.+)/)[1]
const shots = process.env.SHOTS
let browser, site, base

before(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${server.address().port}`
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
  await build({ logLevel: 'error', build: { outDir: 'dist-test' } })
  site = await preview({ logLevel: 'error', build: { outDir: 'dist-test' }, preview: {
    port: 0, host: '127.0.0.1',
    headers: { 'Content-Security-Policy': csp.replaceAll('https://*.supabase.co', process.env.VITE_SUPABASE_URL) },
  } })
  base = `http://127.0.0.1:${site.httpServer.address().port}`
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome', args })
})
after(async () => {
  await browser?.close()
  await site?.close()
  server.closeAllConnections()
  server.close()
})

async function login(email, mobile = true, addOn = true) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1200, height: 900 },
    permissions: ['microphone', 'geolocation'], geolocation: { latitude: 17.4, longitude: 78.5, accuracy: 12 },
  })
  context.setDefaultTimeout(8_000)
  // The questions table is missing from projects that only have the first migration.
  if (!addOn) {
    await context.route('**/rest/v1/questions*', (route) => route.fulfill({
      status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, json: { code: 'PGRST205', message: 'no such table' },
    }))
  }
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) page.errors.push(m.text()) })
  await page.goto(base)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('test')
  await page.getByRole('button', { name: 'Log in' }).click()
  return { context, page }
}
async function begin(page, village) {
  await page.getByLabel('Assembly constituency').fill('Warangal')
  await page.getByLabel('Mandal').fill('Parkal')
  await page.getByLabel('Village').fill(village)
  await page.getByLabel('agreed to be recorded').check()
  await page.getByLabel('agreed to AI').check()
  await page.getByLabel('practice interview').check()
  await page.getByRole('button', { name: 'Start recording' }).click()
  await page.getByText('Location found').waitFor()
}
const stop = async (page) => {
  await page.waitForTimeout(1300)
  await page.getByRole('button', { name: 'Stop and save' }).click()
}
const shot = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true })
const find = (village) => state.interviews.find((i) => i.village === village)

describe('app', { concurrency: true }, () => {
  test('records with consent and uploads', async () => {
    const { context, page } = await login('online@x.test')
    await page.getByLabel('Village').fill('X')
    assert.ok(await page.getByRole('button', { name: 'Start recording' }).isDisabled())
    await begin(page, 'Online Village')
    await page.getByText('What is the main problem here?').waitFor()
    await page.waitForTimeout(1100)
    await page.getByRole('button', { name: 'Next question' }).click()
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Next question' }).click() // going back does not count as asking twice
    await shot(page, 'surveyor-recording')
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.waitForTimeout(3000)
    await page.getByRole('button', { name: 'Resume' }).click()
    assert.ok(await page.getByRole('button', { name: 'Log out' }).isDisabled())
    await stop(page)
    await page.getByText('1 interview(s) uploaded.').waitFor()
    const row = find('Online Village')
    assert.equal(row.latitude, 17.4)
    assert.ok(row.duration_seconds <= 4, `pauses do not count (${row.duration_seconds}s)`)
    assert.deepEqual(row.question_marks.map((m) => m.q), ['What is the main problem here?', 'How long has it been like this?'])
    assert.ok(row.question_marks[1].at >= 1)
    assert.ok(row.consent_given && row.ai_consent_given && row.is_test_record)
    assert.ok(state.audio.get(row.audio_path).length > 100)
    assert.equal(await page.getByLabel('agreed to be recorded').isChecked(), false)

    // An uploaded recording plays, and jumps to where a question was asked.
    const admin = await login('admin@x.test', false)
    await admin.page.getByRole('button', { name: 'Interviews', exact: true }).click()
    const card = admin.page.locator('article', { hasText: 'Online Village' })
    await card.getByRole('button', { name: 'Online Village' }).click()
    await card.locator('.asked button').nth(1).click()
    await admin.page.waitForFunction(() => document.querySelector('audio')?.currentTime > 1)
    await admin.context.close()

    // The place is remembered, and the language switch covers the screen.
    await page.reload()
    assert.equal(await page.getByLabel('Village').inputValue(), 'Online Village')
    await page.getByRole('button', { name: 'తెలుగు' }).click()
    await page.getByRole('button', { name: 'రికార్డింగ్ మొదలుపెట్టండి' }).waitFor()
    await shot(page, 'surveyor-telugu')

    await page.getByRole('button', { name: 'నా ఇంటర్వ్యూలు' }).click()
    await page.getByRole('heading', { name: 'Online Village' }).waitFor()
    assert.deepEqual(page.errors, [])
    await context.close()
  })

  test('opens and records with no signal and an expired login, then uploads', async () => {
    const { context, page } = await login('offline@x.test')
    await page.getByLabel('Assembly constituency').waitFor()
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}))
    await context.setOffline(true)
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))
      localStorage[key] = JSON.stringify({ ...JSON.parse(localStorage[key]), expires_at: 1 })
    })
    await page.reload()
    await begin(page, 'Offline Village')
    await stop(page)
    await page.getByText('Saved on this phone. It will').waitFor()
    assert.equal(find('Offline Village'), undefined)
    await context.setOffline(false)
    await page.getByText('1 interview(s) uploaded.').waitFor({ timeout: 25_000 })
    assert.ok(state.audio.get(find('Offline Village').audio_path).length > 100)
    assert.deepEqual(page.errors, [])
    await context.close()
  })

  test('keeps the interview when an upload fails, and sends it later', async () => {
    const { context, page } = await login('retry@x.test')
    state.failUploadsFor = 'retry@x.test'
    await begin(page, 'Retry Village')
    await stop(page)
    await page.getByText('still waiting to upload').waitFor()
    await page.getByRole('button', { name: 'My interviews' }).click()
    await shot(page, 'surveyor-history')
    state.failUploadsFor = null
    await page.getByRole('button', { name: 'Upload now' }).click()
    await page.getByText('1 interview(s) uploaded.').waitFor()
    assert.ok(find('Retry Village'))
    assert.deepEqual(page.errors, [])
    await context.close()
  })

  test('recovers a recording cut off by a crash', async () => {
    const { context, page } = await login('crash@x.test')
    await begin(page, 'Crash Village')
    await page.waitForTimeout(5600) // one 5-second piece is on disk
    await page.close({ runBeforeUnload: false })
    const again = await context.newPage()
    await again.goto(`${base}/favicon.svg`)
    await again.evaluate(() => new Promise((resolve, reject) => { // pretend a minute has passed
      const open = indexedDB.open('FieldPulse')
      open.onsuccess = () => {
        const tx = open.result.transaction('drafts', 'readwrite')
        const store = tx.objectStore('drafts')
        store.getAll().onsuccess = (e) => e.target.result.forEach((p) => store.put({
          ...p, savedAt: p.savedAt - 60_000, meta: { ...p.meta, date: p.meta.date - 60_000 },
        }))
        tx.oncomplete = () => { open.result.close(); resolve() }
        tx.onabort = reject
      }
    }))
    await again.goto(base)
    await again.getByText('1 interview(s) uploaded.').waitFor()
    assert.ok(find('Crash Village').duration_seconds >= 4)
    await context.close()
  })

  test('resets a forgotten password', async () => {
    const context = await browser.newContext()
    context.setDefaultTimeout(8_000)
    const page = await context.newPage()
    await page.goto(base)
    await page.getByRole('button', { name: 'Forgot password?' }).click()
    await page.getByText('Enter your email first.').waitFor()
    await page.getByLabel('Email').fill('online@x.test')
    await page.getByRole('button', { name: 'Forgot password?' }).click()
    await page.getByText('a reset link is on its way').waitFor()
    await shot(page, 'login')

    // What the link in the email opens.
    const res = await fetch(`${process.env.VITE_SUPABASE_URL}/auth/v1/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'online@x.test' }),
    })
    const s = await res.json()
    await page.goto('about:blank')
    await page.goto(`${base}/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&token_type=bearer&type=recovery`)
    await page.getByRole('textbox', { name: 'New password' }).fill('a-new-password')
    await page.getByRole('button', { name: 'Save password' }).click()
    await page.getByRole('button', { name: 'Start recording' }).waitFor()
    assert.equal(state.passwordChanged, true)
    await context.close()
  })

  test('still works on a database without the add-on', async () => {
    const { context, page } = await login('basic@x.test', true, false)
    await begin(page, 'Basic Village')
    assert.equal(await page.getByRole('button', { name: 'Next question' }).count(), 0)
    await stop(page)
    await page.getByText('1 interview(s) uploaded.').waitFor()
    assert.ok(!('question_marks' in find('Basic Village')))
    await context.close()

    const admin = await login('admin@x.test', false, false)
    await admin.page.getByText('Issue counts need the database add-on').waitFor()
    assert.equal(await admin.page.getByRole('button', { name: 'Questions' }).count(), 0)
    await admin.page.getByRole('button', { name: 'Interviews', exact: true }).click()
    await admin.page.getByRole('button', { name: 'Basic Village' }).click()
    await admin.page.getByText('No transcript').or(admin.page.getByRole('button', { name: 'Approve and transcribe' })).waitFor()
    assert.deepEqual([...page.errors, ...admin.page.errors], [])
    await admin.context.close()
  })

  test('admin transcribes, verifies, asks and approves people', async () => {
    const seed = (id, village) => state.interviews.push({
      id, village, district: 'Khammam', mandal: 'Wyra', surveyor_id: state.users[0].user_id, audio_path: 'a.webm',
      created_at: '2026-12-01T05:00:00Z', duration_seconds: 75, latitude: 17, longitude: 80, gps_accuracy: 20,
      consent_given: true, ai_consent_given: true, is_test_record: true, audio_hash: 'same',
      ai_processing_approved: false, transcript_verified: false, transcription_status: 'pending',
      question_marks: [{ q: 'What is the main problem here?', at: 0 }],
    })
    seed('s1', 'Seed One')
    seed('s2', 'Seed Two')
    const { context, page } = await login('admin@x.test', false)
    page.on('dialog', (d) => d.accept())
    await page.getByRole('heading', { name: 'To do' }).waitFor()
    await page.getByRole('button', { name: 'Interviews', exact: true }).click()
    const card = page.locator('article', { hasText: 'Seed One' })
    await card.getByText('Same audio as 1 other(s)').waitFor()
    await card.getByRole('button', { name: 'Seed One' }).click()
    await card.getByRole('button', { name: 'Approve and transcribe' }).click()
    await card.getByRole('button', { name: 'Check and verify' }).click()
    await card.getByLabel('Transcript').fill('నీళ్ళు లేవు, సరిచేసింది')
    await card.getByRole('button', { name: 'Save as verified' }).click()
    await card.getByText('Verified', { exact: true }).waitFor()
    assert.equal(find('Seed One').verified_transcript, 'నీళ్ళు లేవు, సరిచేసింది')
    await card.getByText('No drinking water supply.').waitFor()
    await shot(page, 'admin-interviews')

    await page.getByLabel('Search').fill('సరిచేసింది')
    assert.equal(await page.locator('article').count(), 1)
    await page.getByRole('button', { name: 'Clear' }).click()
    await page.getByRole('button', { name: 'Overview' }).click()
    await page.getByRole('button', { name: 'Water', exact: true }).waitFor()
    await shot(page, 'admin-overview')
    await page.getByRole('button', { name: 'Interviews', exact: true }).click()

    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download CSV' }).click()
    assert.match((await download).suggestedFilename(), /^fieldpulse-.*\.csv$/)

    await page.getByRole('button', { name: 'Filters' }).click()
    await page.getByLabel('Village').selectOption('Seed Two')
    assert.equal(await page.locator('article').count(), 1)
    await page.getByRole('button', { name: 'Surveyors' }).click()
    await page.getByRole('rowheader', { name: 'Surveyor online' }).waitFor()
    await shot(page, 'admin-surveyors')

    await page.getByRole('button', { name: 'Ask AI' }).click()
    await page.getByLabel('Ask a question').fill('What is wrong?')
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await page.getByText('Water shortage').waitFor()
    await page.getByRole('button', { name: 'Summarise' }).click()
    await page.getByText('No verified interviews match').waitFor()

    await page.getByRole('button', { name: 'Questions' }).click()
    await page.getByRole('button', { name: 'Add question' }).click()
    await page.getByLabel('English').last().fill('Anything else?')
    await page.getByRole('button', { name: 'Save questions' }).click()
    await page.getByText('Saved. Surveyors get').waitFor()
    assert.equal(state.questions.at(-1).text_en, 'Anything else?')
    await shot(page, 'admin-questions')

    await page.getByRole('button', { name: 'People 1' }).click()
    await page.getByLabel('Role for New Person').selectOption('surveyor')
    await page.getByRole('button', { name: 'People', exact: true }).waitFor()
    assert.equal(state.users.find((u) => u.email === 'new@x.test').role, 'surveyor')
    assert.deepEqual(page.errors, [])
    await context.close()
  })
})
