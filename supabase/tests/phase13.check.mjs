// SQL checks for cleared notifications (Phase 13): hidden, never written again, own rows only. To run:
//   node phase13.check.mjs <FinTrack/supabase/migrations folder>
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const db = new PGlite();
let bad = 0;
const check = (name, ok, detail = '') => {
  if (!ok) bad += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? ': ' + detail : ''}`);
};
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, storage, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id bigserial primary key, bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
  alter table storage.objects enable row level security;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`);
for (const file of files) await db.exec(readFileSync(join(dir, file), 'utf8'));
await db.exec(readFileSync(join(dir, files.find((f) => f.includes('phase13'))), 'utf8'));
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${A}', 'asha@example.test', '{"full_name":"Asha Rao"}'), ('${B}', 'b@example.test', '{}')`);
async function as(role, uid, sql, params) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return { ok: true, rows: (await db.query(sql, params)).rows };
  } catch (error) {
    return { ok: false, error: error.message, code: error.code };
  } finally {
    await db.exec('reset role;');
  }
}
const rows = async (sql) => (await db.query(sql)).rows;
const notify = (uid, key) => db.query('select public._notify($1, $2, $3, $4, null, null, $5)', [uid, 'test', 'Title', '', key]);
const seen = async (uid) => (await as('authenticated', uid, 'select id from public.notifications')).rows.length;

await db.exec('delete from public.notifications');
await notify(A, 'one'); await notify(A, 'two'); await notify(B, 'one');
const [{ until }] = await rows(`select max(created_at)::text as until from public.notifications where user_id = '${A}'`);
await notify(A, 'later');
check('clears up to the newest shown', (await as('authenticated', A, 'delete from public.notifications where created_at <= $1', [until])).ok);
check('what came later stays', (await seen(A)) === 1, String(await seen(A)));
check('other people keep theirs', (await seen(B)) === 1);
await notify(A, 'one');
check('the same alert is not written again', (await seen(A)) === 1);
check('kept as read', (await rows('select 1 from public.notifications where dismissed_at is not null and read_at is not null')).length === 2);
check('clearing twice is fine', (await as('authenticated', A, 'delete from public.notifications where created_at <= $1', [until])).ok && (await seen(A)) === 1);
check('dismissed_at is not writable from the app', !(await as('authenticated', A, 'update public.notifications set dismissed_at = null')).ok);
check('the function is not callable', !(await as('authenticated', A, 'select public._dismiss_notification()')).ok);
await db.exec(`delete from auth.users where id = '${A}'`);
check('deleting a user really deletes', (await rows(`select 1 from public.notifications where user_id = '${A}'`)).length === 0);
process.exitCode = bad ? 1 : 0;
