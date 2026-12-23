// SQL checks for Phase 10: deleting a category with its transactions (move or permanent), and
// synced preferences. PGlite with stand-in Supabase auth/storage schemas. To run:
//   node phase10.check.mjs <FinTrack/supabase/migrations folder>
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

// ---------- Move ----------
await save(1, salary, 10_000_00, 'income');
const pets = await addCategory(100, 'Pets');
await save(2, pets, 500_00);
await save(3, pets, 250_00);
await save(4, food, 100_00);
await as(A, `select public.delete_transaction($1, 1, 'del-3')`, [uuid(3)]);
const petPlan = await schedule(200, pets, 'expense');
await as(A, `select public.set_budget($1, $2, 'fixed', 100000, null, 'INR', null, 'b1')`, [uuid(300), pets]);
check('usage counts visible transactions and schedules', (await usage(A, pets)) === '1/1', await usage(A, pets));
check('another person sees nothing in my category', (await usage(B, pets)) === '0/0');
let r = await remove(B, pets, 'move', foodB, null, 'x1');
check('another person cannot delete my category', !r.ok && r.code === 'P0002', r.error);
r = await remove(A, pets, 'move', foodB, null, 'x2');
check('cannot move to another person’s category', !r.ok && r.code === '22023', r.error);
r = await remove(A, pets, 'move', salary, null, 'x3');
check('cannot move an expense category to an income one', !r.ok && r.code === '22023', r.error);
r = await remove(A, pets, 'move', pets, null, 'x4');
check('cannot move to itself', !r.ok && r.code === '22023', r.error);
r = await remove(A, food, 'purge', null, 99, 'x5');
check('a wrong count deletes nothing, also for a built-in category', !r.ok && r.code === '40001', r.error);
let before = await balance(cash);
r = await remove(A, pets, 'move', food, null, 'move-1');
check('move works and reports the count', r.ok && Number(r.rows[0].n) === 1, r.error);
check('moved transactions carry the new name everywhere', (await as(A, `select 1 from public.transaction_list where category_id = $1 and category_name = 'Food'`, [food])).rows.length === 2);
check('analytics has only the new category', Number((await one(A, `select sum(total_minor) as t from public.ledger_summary(null, null, 'month') where category_name = 'Food'`)).t) === 600_00
  && (await as(A, `select 1 from public.ledger_summary(null, null, 'month') where category_name = 'Pets'`)).rows.length === 0);
check('moving does not change the balance', (await balance(cash)) === before);
check('its schedule moved and still runs', (await one(A, `select category_id, status from public.recurring_schedules where id = $1`, [petPlan])).category_id === food);
check('its budget ended', (await as(A, `select 1 from public.category_budgets where category_id = $1 and deleted_at is null`, [pets])).rows.length === 0);
r = await remove(A, pets, 'move', food, null, 'move-1');
check('the same request again changes nothing', r.ok && Number(r.rows[0].n) === 0, r.error);
r = await remove(A, pets, 'purge', null, 0, 'other');
check('a deleted category cannot be deleted differently later', !r.ok && r.code === 'P0002', r.error);

// ---------- Permanent delete ----------
const hobby = await addCategory(101, 'Hobby');
await save(5, hobby, 300_00);
await save(6, hobby, 200_00);
const hobbyPlan = await schedule(201, hobby, 'expense');
await db.query(`insert into public.recurring_runs (user_id, schedule_id, run_on, status, transaction_id) values ($1, $2, current_date, 'created', $3)`, [A, hobbyPlan, uuid(5)]);
before = await balance(cash);
r = await remove(A, hobby, 'purge', null, 1, 'p1');
check('a different count than confirmed is refused', !r.ok && r.code === '40001', r.error);
check('…and nothing was deleted', (await usage(A, hobby)) === '2/1');
r = await remove(A, hobby, 'purge', null, null, 'p2');
check('no count at all is refused', !r.ok && r.code === '40001', r.error);
r = await remove(A, hobby, 'purge', null, 2, 'p3');
check('permanent delete works', r.ok && Number(r.rows[0].n) === 2, r.error);
check('rows and ledger entries are really gone', Number((await db.query(`select (select count(*) from public.transactions where id in ($1, $2)) + (select count(*) from public.ledger_entries where transaction_id in ($1, $2)) as n`, [uuid(5), uuid(6)])).rows[0].n) === 0);
check('the balance is as if they never happened', (await balance(cash)) === before + 500_00);
check('other categories are untouched', (await usage(A, food)) === '2/1', await usage(A, food));
check('its schedule is paused', (await one(A, `select status from public.recurring_schedules where id = $1`, [hobbyPlan])).status === 'paused');
check('the run stays without a link, so its date cannot repeat', (await one(A, `select transaction_id from public.recurring_runs where schedule_id = $1`, [hobbyPlan])).transaction_id === null);
r = await remove(A, hobby, 'purge', null, 2, 'p3');
check('the same request again changes nothing', r.ok && Number(r.rows[0].n) === 0, r.error);

// ---------- Goals ----------
const gift = await addCategory(102, 'Gifts in', 'income');
await save(7, gift, 1000_00, 'income');
await as(A, `select public.save_goal($1, 'Trip', 'INR', 100000, null, null, '', 0, null, 'g1')`, [uuid(400)]);
await as(A, `select public.add_goal_contribution($1, $2, 100000, current_date, '', $3)`, [uuid(401), uuid(400), uuid(7)]);
await as(A, `select public.add_goal_contribution($1, $2, -40000, current_date, '', null)`, [uuid(402), uuid(400)]);
r = await remove(A, gift, 'purge', null, 1, 'p4');
check('refused when a goal would go below zero', !r.ok && r.code === '22023' && /savings goal/.test(r.error), r.error);
await as(A, `select public.delete_goal_contribution($1)`, [uuid(402)]);
check('goal reached before', (await one(A, `select achieved_at from public.savings_goals where id = $1`, [uuid(400)])).achieved_at !== null);
r = await remove(A, gift, 'purge', null, 1, 'p5');
const goal = await one(A, `select g.achieved_at, p.saved_minor from public.savings_goals g join public.goal_progress p on p.goal_id = g.id where g.id = $1`, [uuid(400)]);
check('the goal loses the contribution and is no longer reached', r.ok && Number(goal.saved_minor) === 0 && goal.achieved_at === null, r.error);

// ---------- Preferences ----------
const prefs = (uid, value) => as(uid, `select public.save_user_preferences($1::jsonb) as p`, [JSON.stringify(value)]);
r = await prefs(A, { home: { order: ['cards'], hidden: ['goals'] }, excludedAccountIds: [cash, cashB, 'nonsense'] });
check('only my own accounts are kept', r.ok && JSON.stringify(r.rows[0].p.excludedAccountIds) === JSON.stringify([cash]), r.error);
r = await prefs(A, { categoryChart: 'pie' });
check('a second save keeps the other settings', r.ok && r.rows[0].p.home.hidden[0] === 'goals' && r.rows[0].p.categoryChart === 'pie', r.error);
check('I read my row', (await as(A, `select * from public.user_preferences`)).rows.length === 1);
check('another person does not', (await as(B, `select * from public.user_preferences`)).rows.length === 0);
r = await as(A, `update public.user_preferences set preferences = '{}'`);
check('no direct writes', !r.ok && r.code === '42501', r.error);
r = await as(A, `insert into public.user_preferences (user_id) values ($1)`, [B]);
check('no writes for someone else', !r.ok, r.error);
r = await prefs(A, [1]);
check('must be an object', !r.ok && r.code === '22023', r.error);
r = await prefs(A, { junk: 'x'.repeat(70_000) });
check('size is limited', !r.ok && r.code === '23514', r.error);
await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false);`);
let anon = 0;
for (const sql of [`select * from public.user_preferences`, `select public.save_user_preferences('{}')`, `select public.delete_category('${food}', 'purge', null, 0, 'z')`, `select * from public.category_usage('${food}')`]) await db.query(sql).catch(() => (anon += 1));
await db.exec('reset role');
check('signed-out visitors reach none of it', anon === 4);

console.log(results.join('\n'));
process.exit(results.some((line) => line.startsWith('FAIL')) ? 1 : 0);
