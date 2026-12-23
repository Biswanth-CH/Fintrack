// SQL checks for deleting any category, also the built-in ones (Phase 15). To run:
//   node phase15.check.mjs <FinTrack/supabase/migrations folder>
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
check(`all ${files.length} migrations apply twice`, true);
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

const cash = (await one(A, `select id from public.accounts where is_default_cash`)).id;
const cashB = (await one(B, `select id from public.accounts where is_default_cash`)).id;
const catId = async (uid, name) => (await one(uid, `select id from public.categories where name = $1`, [name])).id;
const food = await catId(A, 'Food');
const salary = await catId(A, 'Salary');
const foodB = await catId(B, 'Food');
const addCategory = async (n, name, kind = 'expense') => {
  const r = await as(A, `insert into public.categories (id, kind, name, description, icon) values ($1, $2, $3, '', 'circle')`, [uuid(n), kind, name]);
  if (!r.ok) throw new Error(r.error);
  return uuid(n);
};
let op = 0;
const save = async (n, category, amount, kind = 'expense') => {
  const r = await as(A, `select * from public.save_transaction($1, $2, $3, $4, current_date, 'Item', '', $5, 'cash', null, $6)`, [uuid(n), kind, cash, amount, category, `op-${++op}`]);
  if (!r.ok) throw new Error(r.error);
};
const remove = (uid, id, mode, target, count, operation) => as(uid, `select public.delete_category($1, $2, $3, $4, $5) as n`, [id, mode, target, count, operation]);
const usage = async (uid, id) => { const u = await one(uid, `select * from public.category_usage($1)`, [id]); return `${u.transaction_count}/${u.schedule_count}`; };
const schedule = async (n, category, kind, goal = null) => {
  await db.query(`insert into public.recurring_schedules (id, user_id, name, kind, amount_minor, currency, account_id, category_id, frequency, start_on, anchor_day, next_run_on, goal_id)
    values ($1, $2, 'Plan', $3, 100, 'INR', $4, $5, 'monthly', current_date, 1, current_date + 30, $6)`, [uuid(n), A, kind, cash, category, goal]);
  return uuid(n);
};


await save(1, salary, 10_000_00, 'income');
await save(2, food, 500_00);
await save(3, food, 250_00);
const other = await catId(A, 'Other');
await save(4, other, 40_00);
const plan = await schedule(200, food, 'expense');
await as(A, `select public.set_budget($1, $2, 'fixed', 100000, null, 'INR', null, 'b1')`, [uuid(300), food]);
check('the app can see that this is allowed', (await one(A, 'select public.built_in_categories_can_go() as ok')).ok === true);
check('usage', (await usage(A, food)) === '2/1', await usage(A, food));
const before = await balance(cash);
let r = await remove(B, food, 'purge', null, 2, 'a');
check('not someone else’s', !r.ok && r.code === 'P0002', r.error);
r = await remove(A, food, 'purge', null, 1, 'b');
check('a wrong count deletes nothing', !r.ok && (await usage(A, food)) === '2/1' && (await balance(cash)) === before, r.error);
r = await remove(A, food, 'purge', null, 2, 'c');
check('a built-in category goes with its transactions', r.ok && Number(r.rows[0].n) === 2, r.error);
check('the balance has the money back', (await balance(cash)) === before + 750_00);
check('nothing of it is left in reports', (await as(A, `select 1 from public.ledger_summary(null, null, 'month') where category_name = 'Food'`)).rows.length === 0);
check('its budget ended', (await as(A, 'select 1 from public.category_budgets where category_id = $1 and deleted_at is null', [food])).rows.length === 0);
check('its recurring item pauses', (await one(A, 'select status from public.recurring_schedules where id = $1', [plan])).status === 'paused');
check('the other person keeps theirs', (await one(B, 'select archived_at from public.categories where id = $1', [foodB])).archived_at === null);
r = await remove(A, food, 'purge', null, 2, 'c');
check('the same request again changes nothing', r.ok && Number(r.rows[0].n) === 0, r.error);
const bills = await catId(A, 'Bills');
r = await remove(A, other, 'move', bills, null, 'd');
check('a built-in category can be moved into another', r.ok && (await usage(A, bills)) === '1/0', r.error);
await db.query('select public.ensure_user_defaults($1)', [A]);
check('deleted ones are not added again', (await as(A, `select 1 from public.categories where name in ('Food', 'Other') and archived_at is null`)).rows.length === 0);
await db.exec('set role anon');
check('not callable without signing in', await db.query('select public.built_in_categories_can_go()').then(() => false, () => true));
await db.exec('reset role');
console.log(results.join('\n'));
process.exitCode = results.some((each) => each.startsWith('FAIL')) ? 1 : 0;
