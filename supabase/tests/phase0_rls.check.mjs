// Throw-away-style SQL check of the Phase 0 migration in PGlite (in-process Postgres) with stand-in
// auth/storage schemas. Not part of npm test (PGlite is not a project dependency). To run:
//   mkdir %TEMP%\\pgcheck && cd %TEMP%\\pgcheck && npm i @electric-sql/pglite@0.3
//   copy this file there, then: node phase0_rls.check.mjs <path to the migration .sql>

import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const migration = readFileSync(process.argv[2], 'utf8');
const db = new PGlite();
const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

// Minimal stand-ins for Supabase's auth + storage schemas and roles.
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, storage, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id bigserial primary key, bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant execute on function storage.foldername(text) to authenticated;
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant usage, select on sequence storage.objects_id_seq to authenticated;
  -- Supabase default: ALL on public tables for API roles
  alter default privileges in schema public grant all on tables to anon, authenticated;
  insert into auth.users (id, raw_user_meta_data) values ('${B}', '{"full_name":"Before Migration"}');
`);

await db.exec(migration);
check('migration applies', true);
await db.exec(migration);
check('migration is idempotent (second run)', true);

const backfilled = await db.query(`select full_name from public.profiles where id = '${B}'`);
check('backfills existing users', backfilled.rows[0]?.full_name === 'Before Migration');

await db.exec(`insert into auth.users (id, raw_user_meta_data) values ('${A}', '{"full_name":"Asha Rao"}')`);
const created = await db.query(`select full_name, base_currency, theme_preference, version from public.profiles where id = '${A}'`);
check('signup trigger creates profile with defaults', JSON.stringify(created.rows[0]) === JSON.stringify({ full_name: 'Asha Rao', base_currency: 'INR', theme_preference: 'system', version: 1 }), JSON.stringify(created.rows[0]));

async function asUser(uid, sql) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return { ok: true, res: await db.query(sql) };
  } catch (error) {
    return { ok: false, error: error.message };
  } finally {
    await db.exec(`reset role;`);
  }
}

let r = await asUser(A, `select id from public.profiles`);
check('RLS: user sees only own profile', r.ok && r.res.rows.length === 1 && r.res.rows[0].id === A);
r = await asUser(A, `update public.profiles set full_name = 'Hacked' where id = '${B}'`);
const bName = (await db.query(`select full_name from public.profiles where id = '${B}'`)).rows[0].full_name;
check('RLS: cannot update another user', bName === 'Before Migration');
r = await asUser(A, `update public.profiles set full_name = 'Asha R', theme_preference = 'dark' where id = '${A}'`);
const after = (await db.query(`select full_name, theme_preference, version from public.profiles where id = '${A}'`)).rows[0];
check('owner can update allowed columns; version bumps', r.ok && after.full_name === 'Asha R' && after.theme_preference === 'dark' && after.version === 2, JSON.stringify(after));
r = await asUser(A, `update public.profiles set version = 99 where id = '${A}'`);
check('cannot write version directly', !r.ok, r.error);
r = await asUser(A, `update public.profiles set created_at = now() - interval '10 years' where id = '${A}'`);
check('cannot rewrite created_at', !r.ok, r.error);
r = await asUser(A, `update public.profiles set id = '${B}' where id = '${A}'`);
check('cannot change id', !r.ok, r.error);
r = await asUser(A, `insert into public.profiles (id) values ('33333333-3333-4333-8333-333333333333')`);
check('cannot insert profiles from the API', !r.ok, r.error);
r = await asUser(A, `delete from public.profiles where id = '${A}'`);
check('cannot delete profiles from the API', !r.ok, r.error);
r = await asUser(A, `update public.profiles set base_currency = 'rupees' where id = '${A}'`);
check('base_currency must be a 3-letter code', !r.ok, r.error);
r = await asUser(A, `update public.profiles set theme_preference = 'sepia' where id = '${A}'`);
check('theme_preference is constrained', !r.ok, r.error);
r = await asUser(A, `select public.handle_new_user()`);
check('handle_new_user not callable by API roles', !r.ok, r.error);
await db.exec(`set role anon;`);
let anonOk = true;
try { await db.query(`select * from public.profiles`); } catch { anonOk = false; }
await db.exec(`reset role;`);
check('anon cannot read profiles', !anonOk);

r = await asUser(A, `insert into storage.objects (bucket_id, name) values ('fintrack-avatars', '${A}/avatar.webp')`);
check('storage: upload into own folder', r.ok, r.error);
r = await asUser(A, `insert into storage.objects (bucket_id, name) values ('fintrack-avatars', '${B}/avatar.webp')`);
check('storage: cannot upload into another user folder', !r.ok, r.error);
r = await asUser(B, `select name from storage.objects`);
check('storage: cannot see another user avatar', r.ok && r.res.rows.length === 0);

await db.exec(`delete from auth.users where id = '${A}'`);
const gone = await db.query(`select 1 from public.profiles where id = '${A}'`);
check('deleting the auth user cascades to the profile', gone.rows.length === 0);

console.log(results.join('\n'));
console.log(`\n${results.filter((l) => l.startsWith('PASS')).length}/${results.length} passed`);
