// SQL checks for alerts of budget groups and of goals that follow an account (Phase 14). To run:
//   node phase14.check.mjs <FinTrack/supabase/migrations folder>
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
await db.exec(readFileSync(join(dir, files.find((f) => f.includes('phase14'))), 'utf8'));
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
const must = async (sql, params, uid = A) => {
  const result = await as('authenticated', uid, sql, params);
  if (!result.ok) throw new Error(sql + ': ' + result.error);
  return result.rows;
};
const cash = (await must('select id from public.accounts where is_default_cash'))[0].id;
const category = async (name) => (await must('select id from public.categories where name = $1', [name]))[0].id;
const [food, bills, shopping] = [await category('Food'), await category('Bills'), await category('Shopping')];
const day = (await db.query("select to_char(date_trunc('month', current_date), 'YYYY-MM-DD') as day")).rows[0].day;
let n = 0;
const spend = async (categoryId, rupees) => {
  n += 1;
  return as('authenticated', A, "select public.save_transaction($1, 'expense', $2, $3, $4::date, $5, '', $6, 'cash', null, $7)", [id(n), cash, rupees * 100, day, 'Item', categoryId, 'op-' + n]);
};
const alerts = async () => (await must("select kind, title, body, entity_id from public.notifications where kind like 'budget%' order by created_at, title"));
const saveGroups = (groups) => must('select public.save_user_preferences($1)', [JSON.stringify({ budgetGroups: groups })]);
const group = { id: id(700), name: 'Living', icon: '', categoryIds: [food, bills], currency: 'INR', limitMinor: 100000 };
await must('delete from public.notifications');

// Food 300 on its own, Living (Food and Bills) 1,000 together.
await saveGroups([group]);
await must("select public.set_budget($1, $2, 'fixed', 30000, null, 'INR', null, 'b1')", [id(500), food]);
await spend(food, 100);
check('nothing to tell yet', (await alerts()).length === 0);
await spend(food, 150);
let list = await alerts();
check('own budget nearly used', list.length === 1 && list[0].title === 'Food budget nearly used' && list[0].entity_id === id(500), JSON.stringify(list));
await spend(bills, 600);
list = await alerts();
check('group nearly used, from a category without its own budget', list.length === 2 && list[1].title === 'Living budget nearly used' && list[1].entity_id === id(700) && list[1].body.includes('850.00 of INR 1,000.00'), JSON.stringify(list));
await spend(food, 200);
list = await alerts();
check('one expense over both limits gives one alert naming both', list.length === 3 && list[2].title === 'Food budget exceeded' && list[2].body.includes('Living exceeded: INR 1,050.00 of INR 1,000.00.'), JSON.stringify(list));
await spend(food, 10);
await spend(bills, 10);
check('neither is told again', (await alerts()).length === 3, JSON.stringify(await alerts()));
await must('delete from public.notifications');
await spend(bills, 10);
check('nor after clearing', (await alerts()).length === 0);
await spend(shopping, 5000);
check('a category outside is left alone', (await alerts()).length === 0);

// The two are independent.
await saveGroups([]);
check('without the group its categories keep their budget', (await must('select 1 from public.category_budgets where category_id = $1 and deleted_at is null', [food])).length === 1);
await db.exec('delete from public.notifications');
await saveGroups([{ ...group, id: id(701), categoryIds: [bills, shopping] }]);
await spend(bills, 1);
check('a new group counts all it holds', (await alerts()).map((each) => each.title).join() === 'Living budget exceeded', JSON.stringify(await alerts()));

// Damaged settings never stop an expense.
await db.exec('delete from public.notifications');
for (const broken of ['x', null, {}, [null], ['x'], [{}], [{ ...group, limitMinor: 'x' }], [{ ...group, limitMinor: 1.5 }], [{ ...group, limitMinor: 9e15 }], [{ ...group, categoryIds: 'x' }], [{ ...group, currency: 7 }], [{ ...group, id: 'not a uuid' }], [{ ...group, name: '' }]]) {
  await saveGroups(broken);
  const result = await spend(food, 1);
  if (!result.ok) check('expense saved with ' + JSON.stringify(broken), false, result.error);
}
check('damaged groups never stop an expense', true);
await saveGroups([{ ...group, id: 'short-id' }]);
check('a group id that is no uuid still alerts', (await spend(food, 1)).ok && (await alerts()).some((each) => each.title === 'Living budget exceeded'), JSON.stringify(await alerts()));
check('the functions are not callable', !(await as('authenticated', A, 'select public._check_budget($1, $2, current_date)', [A, food])).ok && !(await as('authenticated', A, "select public._budget_alert($1, 'x', 'x', 1, 2, 'INR', 'x')", [A])).ok);

// ---------- Goals that follow an account ----------
await db.exec('delete from public.notifications');
const bank = id(800);
await must("select public.create_account($1, 'Bank', 'bank', 'INR', 500000, 'acc')", [bank]);
const goal = async (n, name, currency = 'INR') => must("select public.save_goal($1, $2, $3, 550000, (current_date + 3)::date, $4, '', 0, null, $5)", [id(n), name, currency, bank, 'goal-' + n]);
await goal(810, 'Trip');
const reached = async () => (await must("select title, body from public.notifications where kind = 'goal_achieved'")).map((each) => each.title + '|' + each.body);
const earn = async (rupees, kind = 'income', account = bank) => {
  n += 1;
  const [{ id: categoryId }] = await must('select id from public.categories where kind = $1 limit 1', [kind]);
  await must("select public.save_transaction($1, $2, $3, $4, $5::date, 'Item', '', $6, 'bank', null, $7)", [id(n), kind, account, rupees * 100, day, categoryId, 'op-' + n]);
};
const reminder = async () => { await db.exec("delete from public.notifications where kind = 'goal_due_soon'"); await db.query('select public._send_reminders($1)', [A]); return (await must("select body from public.notifications where kind = 'goal_due_soon'")).map((each) => each.body).join(); };
check('a goal by hand is reminded with what was added', (await reminder()).startsWith('Saved INR 0.00 of'), await reminder());
await must('select public.save_user_preferences($1)', [JSON.stringify({ followingGoalIds: [id(810)] })]);
check('one that follows, with the balance', (await reminder()).startsWith('Saved INR 5,000.00 of INR 5,500.00'), await reminder());
await earn(1000, 'expense');
check('spending tells nothing', (await reached()).length === 0);
await earn(2000);
check('income that reaches the target tells once', (await reached()).join() === 'Goal reached: Trip|You have INR 6,000.00 of your INR 5,500.00 target.', (await reached()).join());
check('no reminder once reached', (await reminder()) === '');
await earn(10); await earn(1000, 'expense'); await earn(1000);
check('not twice a day', (await reached()).length === 1);
await db.exec("delete from public.notifications");
await earn(3000, 'expense');
await goal(811, 'Car');
await must('select public.save_user_preferences($1)', [JSON.stringify({ followingGoalIds: [id(811), id(810)] })]);
await earn(4000);
check('one goal per account', (await reached()).length === 1 && (await reached())[0].includes('Trip'), (await reached()).join());
await db.exec('delete from public.notifications');
await earn(4000, 'expense');
await must("select public.delete_goal($1, 'del')", [id(810)]);
await earn(4000);
check('a cleared goal is silent, the next one follows', (await reached()).length === 1 && (await reached())[0].includes('Car'), (await reached()).join());
check('clearing leaves the account and its transactions', Number((await must('select balance_minor from public.account_balances where account_id = $1', [bank]))[0].balance_minor) === 701000);
for (const broken of ['x', null, {}, [null, 7]]) await must('select public.save_user_preferences($1)', [JSON.stringify({ followingGoalIds: broken })]).then(() => earn(1));
check('damaged settings never stop income', true);
check('the goal functions are not callable', !(await as('authenticated', A, 'select public._send_reminders($1)', [A])).ok && !(await as('authenticated', A, 'select f.* from public.savings_goals g, lateral public._followed_balance(g) f')).ok);
process.exitCode = bad ? 1 : 0;
