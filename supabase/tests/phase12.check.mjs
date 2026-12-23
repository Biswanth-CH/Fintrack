// SQL checks for feedback (Phase 12): saved once, private, limited, emailed through the request
// queue, and saved even when the email can't be sent. PGlite with stand-ins for Vault and pg_net. To run:
//   node phase12.check.mjs <FinTrack/supabase/migrations folder>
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
await db.exec(readFileSync(join(dir, files.find((f) => f.includes('phase12'))), 'utf8'));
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
const send = (uid, n, rating, text) => as('authenticated', uid, 'select public.submit_feedback($1, $2, $3)', [id(n), rating, text]);
const rows = async (sql) => (await db.query(sql)).rows;

check('saved without Vault or pg_net', (await send(A, 1, 4, ' Add dark charts ')).ok);
let [row] = await rows('select * from public.feedback');
check('trimmed, tagged and not emailed', row?.message === 'Add dark charts' && row.app === 'fintrack' && row.email_request_id === null);

await db.exec(`create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
  create schema net; create table net.sent (id bigserial primary key, url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000) returns bigint language sql as $$ insert into net.sent (url, body, headers) values (url, body, headers) returning id $$;`);
check('saved while the secrets are missing', (await send(A, 2, 5, '')).ok && (await rows('select 1 from net.sent')).length === 0);
await db.exec(`insert into vault.decrypted_secrets values ('resend_api_key', 'test-key'), ('feedback_email_to', 'owner@example.test')`);
check('sent', (await send(A, 3, 2, 'Bigger "text" please')).ok);
const [mail] = await rows('select * from net.sent');
check('email has rating, text and who to answer', mail?.body.subject === 'FinTrack feedback: 2 of 5' && mail.body.to[0] === 'owner@example.test' && mail.body.reply_to === 'asha@example.test' && mail.body.text.includes('Bigger "text" please') && mail.body.text.includes('Asha Rao'), JSON.stringify(mail));
check('the same feedback again changes nothing', (await send(A, 3, 1, 'other')).ok && (await rows('select 1 from public.feedback')).length === 3 && (await rows('select 1 from net.sent')).length === 1);
check('bad ratings refused', !(await send(A, 4, 0, '')).ok && !(await send(A, 4, 6, '')).ok && !(await send(A, 4, null, '')).ok);
check('long text refused', (await send(A, 4, 3, 'x'.repeat(2001))).code === '22023');
for (const [role, uid] of [['authenticated', A], ['authenticated', B], ['anon', '']]) {
  check(`${role} ${uid.slice(0, 1)} can't read, write or send mail directly`, !(await as(role, uid, 'select * from public.feedback')).ok && !(await as(role, uid, `insert into public.feedback (id, user_id, rating) values ('${id(9)}', '${A}', 5)`)).ok && !(await as(role, uid, `select public._email_feedback('${id(3)}')`)).ok);
}
check('signed out refused', !(await as('anon', '', 'select public.submit_feedback($1, 5, $2)', [id(10), ''])).ok && !(await send('', 10, 5, '')).ok);
for (let n = 20; n < 27; n += 1) await send(A, n, 5, '');
check('eleventh in a day refused, others not affected', !(await send(A, 40, 5, '')).ok && (await send(B, 41, 5, '')).ok);
await db.exec(`drop function net.http_post(text, jsonb, jsonb, jsonb, int)`);
check('saved when mailing breaks', (await send(B, 42, 3, 'x')).ok && (await rows(`select email_request_id from public.feedback where id = '${id(42)}'`))[0]?.email_request_id === null);
process.exitCode = bad ? 1 : 0;
