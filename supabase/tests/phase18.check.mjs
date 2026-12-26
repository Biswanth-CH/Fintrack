// SQL checks for resets, account deletion, removing adjustments and deleting several transactions (Phase 18). To run:
//   node phase18.check.mjs <FinTrack/supabase/migrations folder>
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const db = new PGlite();
const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? ' — ' + detail : ''}`);
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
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
for (const file of files) for (const pass of [1, 2]) await db.exec(readFileSync(join(dir, file), 'utf8'));
check(`all ${files.length} migrations apply twice`, true);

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
const must = async (uid, sql, params) => {
  const r = await as(uid, sql, params);
  if (!r.ok) throw new Error(`${r.error}\n${sql}`);
  return r.rows;
};
const count = async (table, uid, where = 'true') => Number((await db.query(`select count(*) as n from ${table} where user_id = $1 and ${where}`, [uid])).rows[0].n);
const balances = async (uid) => Object.fromEntries((await must(uid, `select a.name, b.balance_minor from public.account_balances b join public.accounts a on a.id = b.account_id order by a.name`)).map((r) => [r.name, Number(r.balance_minor)]));
let op = 0;
const next = () => `op-${++op}`;
const list = (uid) => must(uid, `select id, kind, version from public.transaction_list order by created_at, id`);
const removeMany = (uid, rows, operation = next()) => as(uid, `select public.delete_transactions($1::jsonb, $2) as n`, [JSON.stringify(rows.map(({ id, version }) => ({ id, version: Number(version) }))), operation]);

/** One person with a bit of everything. Ids start at `n`. */
async function fill(uid, n) {
  await db.query(`insert into auth.users (id) values ($1)`, [uid]);
  const cash = (await must(uid, `select id from public.accounts where is_default_cash`))[0].id;
  const food = (await must(uid, `select id from public.categories where name = 'Food'`))[0].id;
  const salary = (await must(uid, `select id from public.categories where name = 'Salary'`))[0].id;
  const bank = uuid(n + 1), card = uuid(n + 2), own = uuid(n + 3), sub = uuid(n + 4), goal = uuid(n + 5), old = uuid(n + 6);
  await must(uid, `select public.create_account($1, 'Bank', 'bank', 'INR', 100000, $2)`, [bank, next()]);
  await must(uid, `select public.create_account($1, 'Old', 'bank', 'INR', 700, $2)`, [old, next()]);
  await must(uid, `insert into public.categories (id, kind, name, description, icon) values ($1, 'expense', 'Hobby', '', 'circle')`, [own]);
  await must(uid, `select public.create_credit_card($1, 'Card', 'INR', 500000, 5000, 5, 22, '', $2)`, [card, next()]);
  await db.query(`insert into public.subcategories (id, user_id, category_id, name) values ($1, $2, $3, 'Paint')`, [sub, uid, own]);
  const entry = (i, kind, account, amount, category, method) => must(uid, `select public.save_transaction($1, $2, $3, $4, current_date, 'Item', '', $5, $6, null, $7)`, [uuid(n + i), kind, account, amount, category, method, next()]);
  await entry(10, 'income', bank, 50000, salary, null);
  await entry(11, 'expense', bank, 20000, food, 'bank');
  await entry(12, 'expense', bank, 5000, own, 'bank');
  await db.query(`update public.transactions set subcategory_id = $1 where id = $2`, [sub, uuid(n + 12)]);
  await must(uid, `select public.save_transfer($1, $2, $3, 10000, 10000, null, current_date, '', '', null, $4)`, [uuid(n + 13), bank, cash, next()]);
  await must(uid, `select public.save_transfer($1, $2, $3, 700, 700, null, current_date, '', '', null, $4)`, [uuid(n + 14), old, cash, next()]);
  await must(uid, `select public.remove_account($1, $2)`, [old, next()]);
  await must(uid, `select public.pay_credit_card($1, $2, $3, 3000, 3000, current_date, '', null, $4)`, [uuid(n + 15), card, bank, next()]);
  await must(uid, `select public.adjust_account_balance($1, 150000, '', $2)`, [bank, next()]);
  await db.query(`insert into public.category_budgets (id, user_id, category_id, currency, mode, amount_minor) values ($1, $2, $3, 'INR', 'fixed', 90000)`, [uuid(n + 20), uid, food]);
  await db.query(`insert into public.savings_goals (id, user_id, name, currency, target_minor, account_id) values ($1, $2, 'Trip', 'INR', 90000, $3)`, [goal, uid, bank]);
  await db.query(`insert into public.goal_contributions (id, user_id, goal_id, amount_minor, occurred_on, source, transaction_id) values ($1, $2, $3, 4000, current_date, 'transaction', $4), ($5, $2, $3, -1000, current_date, 'manual', null)`, [uuid(n + 21), uid, goal, uuid(n + 10), uuid(n + 22)]);
  await db.query(`insert into public.recurring_schedules (id, user_id, name, kind, amount_minor, currency, account_id, category_id, subcategory_id, frequency, start_on, anchor_day, next_run_on, goal_id)
    values ($1, $2, 'Plan', 'expense', 100, 'INR', $3, $4, $5, 'monthly', current_date, 1, current_date + 30, $6)`, [uuid(n + 23), uid, bank, own, sub, goal]);
  await db.query(`insert into public.recurring_runs (user_id, schedule_id, run_on, status, transaction_id) values ($1, $2, current_date, 'created', $3)`, [uid, uuid(n + 23), uuid(n + 11)]);
  await must(uid, `select public.save_user_preferences('{"openOn":"cards"}'::jsonb)`);
  await db.query(`insert into public.feedback (id, user_id, rating, message) values ($1, $2, 5, 'Good')`, [uuid(n + 30), uid]);
  return { cash, bank, card, goal, food };
}
const TABLES = ['accounts', 'transactions', 'ledger_entries', 'categories', 'subcategories', 'category_budgets', 'savings_goals', 'goal_contributions', 'credit_card_details', 'recurring_schedules', 'recurring_runs', 'notifications', 'user_preferences', 'feedback'].map((t) => `public.${t}`);
const totals = async (uid) => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await count(t, uid)])));

await fill(B, 5000);
const bBefore = await totals(B);
const bBalances = await balances(B);
await fill(A, 1000);
const START = { Bank: 150000, Card: -2000, Cash: 10700, Old: 0 };
same('the test data adds up', await balances(A), START);

// ---------- Adjustments and several at once ----------
let rows = await list(A);
const adjustment = rows.find((r) => r.kind === 'adjustment');
let r = await as(A, `select public.delete_transaction($1, $2, $3)`, [adjustment.id, adjustment.version, next()]);
check('one adjustment can be deleted', r.ok, r.error);
same('its balance does not move', await balances(A), START);
rows = await list(A);
check('it is gone from the list', !rows.some((x) => x.id === adjustment.id));
same('and from the account activity', (await must(A, `select id from public.recent_account_transactions(array[$1]::uuid[], 100)`, [uuid(1001)])).filter((x) => x.id === adjustment.id), []);
await must(A, `select public.adjust_account_balance($1, 160000, '', $2)`, [uuid(1001), next()]);
rows = await list(A);
const mixed = rows.filter((x) => x.kind === 'adjustment' || x.id === uuid(1011) || x.id === uuid(1013) || x.id === uuid(1015));
same('four are selected', mixed.length, 4);
r = await removeMany(A, mixed.map((x, i) => (i === 3 ? { ...x, version: 99 } : x)));
check('one that changed elsewhere stops all of them', !r.ok && r.code === '40001' && (await list(A)).length === rows.length, r.error);
r = await removeMany(B, mixed);
check('nobody else can delete them', r.ok && Number(r.rows[0].n) === 0 && (await list(A)).length === rows.length, r.error);
const opening = rows.filter((x) => x.kind === 'opening_balance');
const before = await balances(A);
r = await as(A, `select public.delete_transaction($1, $2, $3)`, [opening[0].id, opening[0].version, next()]);
check('an opening balance can be deleted', r.ok, r.error);
r = await removeMany(A, opening);
check('the rest of them together, without the one already gone', r.ok && Number(r.rows[0].n) === opening.length - 1, r.error);
same('and no balance moves', await balances(A), before);
check('no opening balance is left in the list', !(await list(A)).some((x) => x.kind === 'opening_balance'));
r = await removeMany(A, mixed, 'same');
check('all four go', r.ok && Number(r.rows[0].n) === 4, r.error);
// 160000 without an expense of 20000, a transfer out of 10000 and a card payment of 3000.
const AFTER = { Bank: 193000, Card: -5000, Cash: 700, Old: 0 };
same('only the ordinary ones move balances', await balances(A), AFTER);
r = await removeMany(A, mixed, 'same');
check('sending it again changes nothing', r.ok && Number(r.rows[0].n) === 0 && JSON.stringify(await balances(A)) === JSON.stringify(AFTER), r.error);

// ---------- Resets ----------
const reset = (uid, parts, keep = true) => as(uid, `select public.reset_data($1::text[], $2) as parts`, [parts, keep]);
r = await reset(A, []);
check('nothing chosen is refused', !r.ok && r.code === '22023', r.error);
r = await reset(A, ['transactions', 'profiles']);
check('an unknown part is refused', !r.ok && r.code === '22023', r.error);
r = await reset(A, ['budgets']);
same('budgets alone', [r.rows?.[0].parts, await count('public.category_budgets', A), (await list(A)).length], [['budgets'], 0, 3]);
r = await reset(A, ['transactions'], true);
check('transactions go', r.ok, r.error);
same('and balances stay', await balances(A), AFTER);
same('and the list is empty', await list(A), []);
same('the goal keeps its savings', Number((await must(A, `select saved_minor from public.goal_progress`))[0].saved_minor), 3000);
same('the schedule stays', await count('public.recurring_schedules', A), 1);
await must(A, `select public.save_transaction($1, 'expense', $2, 3000, current_date, 'Item', '', null, 'bank', null, $3)`, [uuid(1100), uuid(1001), next()]);
r = await reset(A, ['transactions'], false);
same('or go back to the opening balance', await balances(A), AFTER);
r = await reset(A, ['categories']);
same('categories take what depends on them along', r.rows?.[0].parts, ['transactions', 'budgets', 'recurring', 'categories']);
same('and are the starting ones again', [await count('public.categories', A), await count('public.categories', A, 'is_default'), await count('public.subcategories', A), await count('public.savings_goals', A)], [12, 12, 0, 1]);
r = await reset(A, ['accounts']);
same('accounts take transactions and recurring along', r.rows?.[0].parts, ['transactions', 'recurring', 'accounts']);
same('only an empty Cash is left', await balances(A), { Cash: 0 });
same('B is untouched by the resets', [await totals(B), await balances(B)], [bBefore, bBalances]);

const C = '33333333-3333-4333-8333-333333333333';
await fill(C, 9000);
await must(C, `select public.delete_category($1, 'move', $2, 0, $3)`, [(await must(C, `select id from public.categories where name = 'Bills'`))[0].id, (await must(C, `select id from public.categories where name = 'Other'`))[0].id, next()]);
check('there are notifications to clear', (await count('public.notifications', C)) > 0);
r = await reset(C, ['everything']);
check('everything goes', r.ok, r.error);
const left = await totals(C);
same('only Cash, the starting categories and the settings are left', Object.fromEntries(Object.entries(left).filter(([k, n]) => n > 0 && k !== 'public.feedback')), { 'public.accounts': 1, 'public.categories': 12, 'public.user_preferences': 1 });
same('the profile stays', Number((await db.query(`select count(*) as n from public.profiles where id = $1`, [C])).rows[0].n), 1);
r = await reset(C, ['everything']);
check('a second time is harmless', r.ok, r.error);

// ---------- Deleting the account ----------
const D = '44444444-4444-4444-8444-444444444444';
await fill(D, 13000);
r = await as(D, `select public.delete_my_account('delete my account')`);
check('the exact words are needed', !r.ok && r.code === '22023', r.error);
r = await as('', `select public.delete_my_account('DELETE MY ACCOUNT')`);
check('signed out, nothing can be deleted', !r.ok && r.code === '28000', r.error);
await db.query(`insert into storage.objects (bucket_id, name) values ('fintrack-avatars', $1)`, [`${D}/avatar.webp`]);
r = await as(D, `select public.delete_my_account('DELETE MY ACCOUNT')`);
check('it waits for the picture', !r.ok && (await count('public.transactions', D)) > 0, r.error);
await db.query(`delete from storage.objects`);
r = await as(D, `select public.delete_my_account('DELETE MY ACCOUNT')`);
check('then it goes', r.ok, r.error);
same('no row is left anywhere', Object.values(await totals(D)).reduce((a, b) => a + b, 0), 0);
same('nor the profile, nor the login', (await db.query(`select (select count(*) from public.profiles where id = $1)::int + (select count(*) from auth.users where id = $1)::int as n`, [D])).rows[0].n, 0);
r = await as(D, `select public.create_account($1, 'Back', 'bank', 'INR', 100, 'late')`, [uuid(13999)]);
check('a late change can’t bring it back', !r.ok, 'it was accepted');
same('B still has everything', [await totals(B), await balances(B)], [bBefore, bBalances]);
await fill(D, 13000);
check('the same person can start again', true);

// ---------- A notification deleted in the app is still only dismissed ----------
const notes = await count('public.notifications', B);
await must(B, `delete from public.notifications`);
same('clearing in the app keeps the marks', await count('public.notifications', B), notes);
const anon = (await db.query(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('resets_ready', 'delete_transactions', 'reset_data', 'delete_my_account') and has_function_privilege('anon', p.oid, 'execute')`)).rows;
same('signed-out visitors can call none of it', anon, []);

console.log(results.join('\n'));
if (results.some((x) => x.startsWith('FAIL'))) process.exit(1);
