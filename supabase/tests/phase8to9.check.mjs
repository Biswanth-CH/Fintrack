// SQL checks for Phases 8–9: the server contracts the offline sync queue relies on, and the
// profile accent colour. PGlite with stand-in Supabase auth/storage schemas. To run:
//   node phase8to9.check.mjs <FinTrack/supabase/migrations folder>
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const db = new PGlite();
const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? ' — ' + detail : ''}`);
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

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
  alter table storage.objects enable row level security;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`);
// Each file twice in a row: running one again must be harmless.
for (const file of files) for (const pass of [1, 2]) await db.exec(readFileSync(join(dir, file), 'utf8'));
check(`all ${files.length} migrations (incl. phase 9 accent) apply twice`, true);
await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}')`);

async function as(uid, sql, params) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return { ok: true, rows: (await db.query(sql, params)).rows };
  } catch (error) {
    return { ok: false, error: error.message, code: error.code };
  } finally {
    await db.exec('reset role;');
  }
}
const one = async (uid, sql, params) => (await as(uid, sql, params)).rows[0];
const balance = async (account) => Number((await one(A, `select balance_minor from public.account_balances where account_id = $1`, [account])).balance_minor);

// ---------- Accent colour ----------
let r = await as(A, `update public.profiles set accent_color = '#3B82F6' where id = $1 returning accent_color, version`, [A]);
check('person can set their own accent colour', r.ok && r.rows[0]?.accent_color === '#3B82F6', r.error);
r = await as(A, `update public.profiles set accent_color = null where id = $1 returning accent_color`, [A]);
check('…and clear it (back to default)', r.ok && r.rows[0]?.accent_color === null, r.error);
r = await as(A, `update public.profiles set accent_color = 'red' where id = $1`, [A]);
check('accent colour must be #RRGGBB', !r.ok && r.code === '23514', r.ok ? 'accepted' : r.error);
r = await as(A, `update public.profiles set accent_color = '#3b82f6' where id = $1`, [A]);
check('accent colour must be upper case (the app normalises)', !r.ok && r.code === '23514', r.ok ? 'accepted' : r.error);
r = await as(B, `update public.profiles set accent_color = '#FF0000' where id = $1 returning id`, [A]);
check('another person cannot change my accent (RLS)', r.ok && r.rows.length === 0, r.error);
r = await as(A, `update public.profiles set version = 99 where id = $1`, [A]);
check('version is still not client-writable', !r.ok, r.ok ? 'accepted' : '');

// ---------- Offline queue contracts (#15, #16) ----------
const cash = (await one(A, `select id from public.accounts where is_default_cash`)).id;
const food = (await one(A, `select id from public.categories where name = 'Food'`)).id;
const start = await balance(cash);
const save = (id, amount, op, version = null) =>
  as(A, `select * from public.save_transaction($1, 'expense', $2, $3, current_date, 'Offline lunch', '', $4, 'cash', $5, $6)`, [id, cash, amount, food, version, op]);

// #15: an offline expense is sent, the connection drops before the answer, the queue sends it again.
r = await save(uuid(1), 25000, 'op-offline-1');
check('#15 queued expense is applied once on first send', r.ok && (await balance(cash)) === start - 25000, r.error);
r = await save(uuid(1), 25000, 'op-offline-1');
check('#15 the same operation sent again (replay) is a no-op', r.ok && (await balance(cash)) === start - 25000, r.error);
const tx = await one(A, `select version from public.transactions where id = $1`, [uuid(1)]);
check('#15 exactly one transaction exists for the replayed operation', Number((await one(A, `select count(*)::int n from public.transactions where id = $1`, [uuid(1)])).n) === 1);

// Chained offline edits: edit 1 expects v1, edit 2 was made offline expecting v2.
r = await save(uuid(1), 30000, 'op-offline-2', Number(tx.version));
check('chained edit 1 (expects the current version) succeeds', r.ok && (await balance(cash)) === start - 30000, r.error);
const v2 = Number((await one(A, `select version from public.transactions where id = $1`, [uuid(1)])).version);
check('a successful edit raises the version by exactly one', v2 === Number(tx.version) + 1, `v=${v2}`);
r = await save(uuid(1), 35000, 'op-offline-3', Number(tx.version));
check('#16 a stale expected version is refused as a conflict (40001), nothing applied', !r.ok && r.code === '40001' && (await balance(cash)) === start - 30000, r.ok ? 'accepted' : r.error);
r = await save(uuid(1), 35000, 'op-offline-3', v2);
check('#16 the same failed operation succeeds when retried with the latest version', r.ok && (await balance(cash)) === start - 35000, r.error);
const latest = await as(A, `select version from public.transactions where id = $1 limit 1`, [uuid(1)]);
check('the queue can read the latest version of its own row', latest.ok && Number(latest.rows[0].version) === v2 + 1, latest.error);
const foreign = await as(B, `select version from public.transactions where id = $1 limit 1`, [uuid(1)]);
check('…but not of another person’s row (RLS)', foreign.ok && foreign.rows.length === 0, foreign.error);

// Delete replay.
const v3 = Number(latest.rows[0].version);
r = await as(A, `select * from public.delete_transaction($1, $2, 'op-offline-del')`, [uuid(1), v3]);
check('queued delete applies and restores the balance', r.ok && (await balance(cash)) === start, r.error);
r = await as(A, `select * from public.delete_transaction($1, $2, 'op-offline-del')`, [uuid(1), v3]);
check('queued delete replay is a no-op', r.ok && (await balance(cash)) === start, r.error);

// Validation failures are permanent (the queue marks them failed instead of retrying forever).
r = await save(uuid(2), 0, 'op-offline-bad');
check('#16 an invalid queued change is refused with 22023 and changes nothing', !r.ok && r.code === '22023' && (await balance(cash)) === start, r.ok ? 'accepted' : `${r.code} ${r.error}`);

// Category created offline with a client id, sent twice.
r = await as(A, `insert into public.categories (id, kind, name, description, icon) values ($1, 'expense', 'Offline cat', '', 'tag') returning id`, [uuid(3)]);
check('category with a client-made id is created', r.ok, r.error);
r = await as(A, `insert into public.categories (id, kind, name, description, icon) values ($1, 'expense', 'Offline cat', '', 'tag')`, [uuid(3)]);
check('sending it again reports 23505 (the queue treats that as already done)', !r.ok && r.code === '23505', r.ok ? 'accepted twice' : r.error);
check('…and only one such category exists', Number((await one(A, `select count(*)::int n from public.categories where id = $1`, [uuid(3)])).n) === 1);

// Account edits chained offline.
const acc = await one(A, `select id, version from public.accounts where id = $1`, [cash]);
r = await as(A, `select * from public.update_account($1, 'Wallet cash', 'INR', $2, 'op-acc-1')`, [cash, acc.version]);
check('queued account edit applies', r.ok, r.error);
r = await as(A, `select * from public.update_account($1, 'Wallet cash', 'INR', $2, 'op-acc-1')`, [cash, acc.version]);
check('queued account edit replay is a no-op (same op id)', r.ok, r.error);
r = await as(A, `select * from public.update_account($1, 'Pocket', 'INR', $2, 'op-acc-2')`, [cash, acc.version]);
check('#16 account edit on a stale version is a conflict', !r.ok && r.code === '40001', r.ok ? 'accepted' : r.error);

const failed = results.filter((x) => x.startsWith('FAIL'));
console.log(results.join('\n'));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
