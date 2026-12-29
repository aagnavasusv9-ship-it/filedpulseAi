// Runs the real migration in an in-memory Postgres and checks who can do what.
import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const [ANA, BEN, ADMIN, NEW] = ['a', 'b', 'c', 'd'].map((c) => c.repeat(8) + '-0000-4000-8000-000000000000')
const read = (name) => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8')
const sql = read('20261229000000_fieldpulse')
const more = read('20261229010000_questions_reviews_issues')
let db

// The parts of Supabase the migration relies on.
const SUPABASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage;
  grant usage on schema auth, storage, public to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to authenticated, anon;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`

const as = (uid, query, params, role = 'authenticated') => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.uid', $1, true)`, [uid ?? ''])
  await tx.exec(`set local role ${role}`)
  return (await tx.query(query, params)).rows
})
let n = 0
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
async function add(uid, over = {}) {
  const id = uuid()
  const row = {
    id, surveyor_id: uid, district: 'D', mandal: 'M', village: 'V', duration_seconds: 40,
    consent_given: true, ai_consent_given: true, is_test_record: true, audio_path: `${uid}/${id}.webm`, ...over,
  }
  const cols = Object.keys(row)
  await as(uid, `insert into interviews (${cols}) values (${cols.map((_, i) => `$${i + 1}`)})
    on conflict (id) do nothing`, Object.values(row))
  return id
}

before(async () => {
  db = new PGlite()
  await db.exec(SUPABASE)
  await db.exec(sql)
  await db.exec(sql) // must be safe to run twice
  await db.exec(more)
  await db.exec(more)
  for (const [id, email] of [[ANA, 'ana@x.test'], [BEN, 'ben@x.test'], [ADMIN, 'admin@x.test'], [NEW, 'new@x.test']]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
  }
  await db.query(`update user_roles set role = 'surveyor' where user_id in ($1, $2)`, [ANA, BEN])
  await db.query(`update user_roles set role = 'admin' where user_id = $1`, [ADMIN])
})

test('new sign-ups wait for approval and cannot add interviews', async () => {
  assert.deepEqual(await as(NEW, 'select role from user_roles'), [{ role: 'pending' }])
  await assert.rejects(add(NEW), /row-level security/)
})

test('surveyors see only their own interviews, admins see all, visitors none', async () => {
  await add(ANA)
  await add(BEN)
  assert.ok((await as(ANA, 'select surveyor_id from interviews')).every((r) => r.surveyor_id === ANA))
  const all = await as(ADMIN, 'select distinct surveyor_id from interviews')
  assert.equal(all.length, 2)
  await assert.rejects(as(null, 'select * from interviews', [], 'anon'), /permission denied/)
})

test('surveyors cannot fake owners, consent, paths, approval or roles', async () => {
  await assert.rejects(add(ANA, { surveyor_id: BEN }), /row-level security/)
  await assert.rejects(add(ANA, { consent_given: false }), /check constraint/)
  await assert.rejects(add(ANA, { audio_path: `${BEN}/x.webm` }), /row-level security/)
  await assert.rejects(add(ANA, { ai_processing_approved: true }), /permission denied/)
  await assert.rejects(as(ANA, `update interviews set village = 'X'`), /permission denied/)
  await assert.rejects(as(ANA, 'delete from interviews'), /permission denied/)
  await assert.rejects(as(ANA, `update user_roles set role = 'admin'`), /permission denied/)
  await assert.rejects(as(ANA, `select set_user_role($1, 'admin')`, [ANA]), /Administrator/)
})

test('audio folders are private to their surveyor', async () => {
  const put = (uid, name) => as(uid, `insert into storage.objects (bucket_id, name) values ('interview-audio', $1)`, [name])
  await put(ANA, `${ANA}/1.webm`)
  await assert.rejects(put(ANA, `${BEN}/1.webm`), /row-level security/)
  await assert.rejects(put(NEW, `${NEW}/1.webm`), /row-level security/)
  assert.equal((await as(BEN, 'select * from storage.objects')).length, 0)
  assert.equal((await as(ADMIN, 'select * from storage.objects')).length, 1)
})

test('only admins approve, and only test interviews with AI consent', async () => {
  const approve = (uid, id) => as(uid, 'select approve_ai_interview($1) ok', [id])
  const id = await add(ANA)
  await assert.rejects(approve(ANA, id), /Administrator/)
  await assert.rejects(approve(ADMIN, await add(ANA, { is_test_record: false })), /Only test interviews/)
  await assert.rejects(approve(ADMIN, await add(ANA, { ai_consent_given: false })), /Only test interviews/)
  assert.deepEqual(await approve(ADMIN, id), [{ ok: true }])
})

test('verifying needs a finished transcript and records who did it', async () => {
  const id = await add(ANA)
  const verify = (uid, text) => as(uid, 'select verify_interview_transcript($1, $2) ok', [id, text])
  await assert.rejects(verify(ADMIN, 'text'), /no completed transcript/)
  await db.query(`update interviews set transcript = 't', transcription_status = 'completed' where id = $1`, [id])
  await assert.rejects(verify(ANA, 'text'), /Administrator/)
  await assert.rejects(verify(ADMIN, '  '), /empty/)
  await verify(ADMIN, ' fixed ')
  const [row] = await as(ADMIN, 'select verified_transcript v, transcript_verified_by b from interviews where id = $1', [id])
  assert.deepEqual(row, { v: 'fixed', b: ADMIN })
})

test('admins set roles, but not their own', async () => {
  const set = (id, role) => as(ADMIN, 'select set_user_role($1, $2) ok', [id, role])
  await assert.rejects(set(ADMIN, 'surveyor'), /own role/)
  await assert.rejects(set(NEW, 'boss'), /check constraint/)
  await set(NEW, 'surveyor')
  await add(NEW)
})

test('admins edit the questions, approved people read them', async () => {
  const save = (uid, list) => as(uid, 'select save_questions($1) ok', [JSON.stringify(list)])
  await assert.rejects(save(ANA, []), /Administrator/)
  await save(ADMIN, [{ text_en: 'Old' }])
  await save(ADMIN, [{ text_en: ' Water? ', text_te: 'నీళ్ళు?' }, { text_en: 'Roads?', text_te: '' }])
  assert.deepEqual(await as(ANA, 'select * from questions order by position'),
    [{ position: 1, text_en: 'Water?', text_te: 'నీళ్ళు?' }, { position: 2, text_en: 'Roads?', text_te: null }])
  await assert.rejects(save(ADMIN, [{ text_en: '' }]), /check constraint/)
  assert.equal((await as(ANA, 'select * from questions')).length, 2, 'a failed save keeps the old list')
  await assert.rejects(as(ANA, 'delete from questions'), /permission denied/)
})

test('reviews need an admin, and a reason when rejecting', async () => {
  const id = await add(ANA, { question_marks: JSON.stringify([{ q: 'Water?', at: 3 }]) })
  const review = (uid, status, note) => as(uid, 'select review_interview($1, $2, $3) ok', [id, status, note])
  await assert.rejects(review(ANA, 'accepted', null), /Administrator/)
  await assert.rejects(review(ADMIN, 'rejected', ' '), /reason/)
  await assert.rejects(review(ADMIN, 'maybe', null), /check constraint/)
  await review(ADMIN, 'rejected', 'Too noisy')
  const [row] = await as(ANA, 'select review_status s, review_note n from interviews where id = $1', [id])
  assert.deepEqual(row, { s: 'rejected', n: 'Too noisy' })
  await assert.rejects(add(ANA, { review_status: 'accepted' }), /permission denied/)
  await assert.rejects(add(ANA, { question_marks: '{}' }), /check constraint/)
})

test('correcting a transcript drops the old analysis', async () => {
  const id = await add(ANA)
  await db.query(`update interviews set transcription_status = 'completed', verified_transcript = 'a', analysis = '{}' where id = $1`, [id])
  await as(ADMIN, 'select verify_interview_transcript($1, $2)', [id, 'b'])
  assert.equal((await as(ADMIN, 'select analysis from interviews where id = $1', [id]))[0].analysis, null)
})
