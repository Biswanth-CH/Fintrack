// SQL checks of Phases 4–7 (budgets, goals, credit cards, recurring schedules, reminders) in
// PGlite with stand-in Supabase auth/storage schemas. Not part of npm test. To run:
//   npm i @electric-sql/pglite@0.3   (in a scratch folder), copy this file there, then
//   node phase4to7.check.mjs <FinTrack/supabase/migrations folder>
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
check(`all ${files.length} migrations apply twice (idempotent, no pg_cron needed)`, true);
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
async function bad(name, uid, sql, params, pattern) {
  const r = await as(uid, sql, params);
  check(name, !r.ok && (!pattern || pattern.test(r.error)), r.ok ? 'was accepted' : r.error);
}
const one = async (uid, sql, params) => (await as(uid, sql, params)).rows[0];
const balance = async (account) => Number((await one(A, `select balance_minor from public.account_balances where account_id = $1`, [account])).balance_minor);
const totals = async () => {
  const r = await as(A, `select kind, currency, total_minor from public.period_totals('2000-01-01', '2100-01-01')`);
  return Object.fromEntries(r.rows.map((x) => [`${x.kind}:${x.currency}`, Number(x.total_minor)]));
};
const notes = async (kind) => Number((await one(A, `select count(*)::int n from public.notifications where kind = $1`, [kind])).n);
const today = (await db.query(`select current_date::text d`)).rows[0].d;
const monthStart = today.slice(0, 8) + '01';

const cash = (await one(A, `select id from public.accounts where is_default_cash`)).id;
const cat = async (name) => (await one(A, `select id from public.categories where name = $1`, [name])).id;
const food = await cat('Food');
const bills = await cat('Bills');
const salary = await cat('Salary');

// ---------- Phase 4: wizard, budgets ----------
const bank = uuid(1);
let r = await as(A, `select * from public.create_account_with_plan($1, 'HDFC', 'bank', 'INR', 1000000, $2::jsonb, $3::jsonb, 'op-wiz')`, [
  bank,
  JSON.stringify([
    { id: uuid(11), category_id: food, mode: 'fixed', amount_minor: 1000000, basis_points: null, currency: 'INR' },
    { id: uuid(12), category_id: bills, mode: 'percent', amount_minor: null, basis_points: 1000, currency: 'INR' },
  ]),
  JSON.stringify([{ id: uuid(21), name: 'Trip', target_minor: 5000000, due_on: null, starting_minor: 100000 }]),
]);
check('wizard creates account + 2 budgets + goal in one call', r.ok, r.error);
r = await as(A, `select * from public.create_account_with_plan($1, 'HDFC', 'bank', 'INR', 1000000, '[]', '[]', 'op-wiz')`, [bank]);
check('wizard replay is a no-op', r.ok && (await balance(bank)) === 1000000 && Number((await one(A, `select count(*)::int n from public.category_budgets`)).n) === 2, r.error);
await bad('wizard is atomic: a bad budget creates nothing', A, `select * from public.create_account_with_plan($1, 'Bad', 'bank', 'INR', 0, $2::jsonb, '[]', 'op-wiz-bad')`,
  [uuid(2), JSON.stringify([{ id: uuid(13), category_id: salary, mode: 'fixed', amount_minor: 5, currency: 'INR' }])], /expense categories/);
check('…and the account from the failed wizard does not exist', Number((await one(A, `select count(*)::int n from public.accounts where id = $1`, [uuid(2)])).n) === 0);

// _budget_usage is internal: read it as the owner.
const usageOwner = async (category) => {
  const row = (await db.query(`select (u).o_limit l, (u).o_spent s from (select public._budget_usage(b, $2::date) u from public.category_budgets b where category_id = $1 and deleted_at is null) x`, [category, monthStart])).rows[0];
  return { limit: Number(row.l), spent: Number(row.s) };
};
r = await as(A, `select public._budget_usage(b, current_date) from public.category_budgets b limit 1`);
check('internal budget maths not callable by clients', !r.ok);

await as(A, `select public.save_transaction($1,'income',$2,10000000,$3,'Salary','',$4,'bank',null,'op-inc-1')`, [uuid(31), bank, today, salary]);
let u = await usageOwner(bills);
check('percent budget = 10% of month income (₹1,00,000 → ₹10,000)', u.limit === 1000000, JSON.stringify(u));
check('fixed budget unaffected by income (#11)', (await usageOwner(food)).limit === 1000000);
await as(A, `select public.save_transaction($1,'income',$2,5000000,$3,'Bonus','',$4,'bank',null,'op-inc-2')`, [uuid(32), bank, today, salary]);
check('percent budget follows income changes (#12): ₹15,000', (await usageOwner(bills)).limit === 1500000);
check('fixed budget still ₹10,000 after more income (#11)', (await usageOwner(food)).limit === 1000000);
await as(A, `select public.save_transfer($1,$2,$3,200000,200000,null,$4,'move','',null,'op-tr-1')`, [uuid(33), bank, cash, today]);
check('transfers do not change percent budgets', (await usageOwner(bills)).limit === 1500000);

await as(A, `select public.save_transaction($1,'expense',$2,850000,$3,'Groceries','',$4,'bank',null,'op-exp-1')`, [uuid(34), bank, today, food]);
check('85% of Food budget → one "nearly used" notification', (await notes('budget_near')) === 1 && (await notes('budget_exceeded')) === 0);
await as(A, `select public.save_transaction($1,'expense',$2,10000,$3,'Snack','',$4,'cash',null,'op-exp-2')`, [uuid(35), cash, today, food]);
check('a second expense at 86% does not repeat it', (await notes('budget_near')) === 1);
await as(A, `select public.save_transaction($1,'expense',$2,200000,$3,'Dinner','',$4,'bank',null,'op-exp-3')`, [uuid(36), bank, today, food]);
check('over 100% → one "exceeded" notification', (await notes('budget_exceeded')) === 1);
check('budget spent = ₹10,600', (await usageOwner(food)).spent === 1060000);

r = await as(A, `select * from public.set_budget($1,$2,'fixed',2000000,null,'INR',null,'op-b-edit')`, [uuid(99), food]);
check('editing a budget updates the existing one (no duplicate)', r.ok && r.rows[0].id === uuid(11) && Number((await one(A, `select count(*)::int n from public.category_budgets where category_id = $1 and deleted_at is null`, [food])).n) === 1, r.error);
check('editing a budget does not modify past transactions', Number((await one(A, `select count(*)::int n from public.transactions where id = $1 and version = 1`, [uuid(34)])).n) === 1);
r = await as(A, `select * from public.set_budget($1,$2,'fixed',2000000,null,'INR',1,'op-b-stale')`, [uuid(99), food]);
check('stale budget edit rejected (40001)', !r.ok && r.code === '40001', r.error);
await bad('budget on an income category refused', A, `select * from public.set_budget($1,$2,'fixed',100,null,'INR',null,'op-b-x')`, [uuid(14), salary], /expense categories/);
await bad('percent over 100 refused', A, `select * from public.set_budget($1,$2,'percent',null,10001,'INR',null,'op-b-y')`, [uuid(15), food], /percentage/);
await bad('clients cannot write budgets directly', A, `insert into public.category_budgets (id,user_id,category_id,currency,mode,amount_minor) values ($1,$2,$3,'INR','fixed',1)`, [uuid(16), A, food]);

// archiving a category ends its budget, history stays
const custom = uuid(17);
await as(A, `insert into public.categories (id, kind, name, icon) values ($1, 'expense', 'Pets', 'paw-print')`, [custom]);
await as(A, `select * from public.set_budget($1,$2,'fixed',100000,null,'INR',null,'op-b-pets')`, [uuid(18), custom]);
await as(A, `select public.save_transaction($1,'expense',$2,5000,$3,'Food for cat','',$4,'cash',null,'op-pet')`, [uuid(37), cash, today, custom]);
await as(A, `update public.categories set archived_at = now() where id = $1`, [custom]);
check('deleting a category ends its budget', Number((await one(A, `select count(*)::int n from public.category_budgets where category_id = $1 and deleted_at is null`, [custom])).n) === 0);
check('…and keeps its transactions with the category name', (await one(A, `select category_name from public.transaction_list where id = $1`, [uuid(37)]))?.category_name === 'Pets');

// ---------- Phase 4: goals ----------
const trip = uuid(21);
const saved = async (goal) => Number((await one(A, `select saved_minor from public.goal_progress where goal_id = $1`, [goal])).saved_minor);
check('wizard goal has its starting amount', (await saved(trip)) === 100000);
r = await as(A, `select * from public.add_goal_contribution($1,$2,400000,$3,'Dec',null)`, [uuid(41), trip, today]);
check('manual contribution updates goal progress (#13)', r.ok && (await saved(trip)) === 500000, r.error);
await as(A, `select * from public.add_goal_contribution($1,$2,400000,$3,'Dec',null)`, [uuid(41), trip, today]);
check('contribution replay is applied once', (await saved(trip)) === 500000);
r = await as(A, `select * from public.add_goal_contribution($1,$2,1000000,$3,'from salary',$4)`, [uuid(42), trip, today, uuid(31)]);
check('transaction-linked contribution', r.ok && (await saved(trip)) === 1500000, r.error);
await bad('same transaction cannot count twice for a goal', A, `select * from public.add_goal_contribution($1,$2,10,$3,'',$4)`, [uuid(43), trip, today, uuid(31)], /already counts/);
await bad('expenses cannot count toward a goal', A, `select * from public.add_goal_contribution($1,$2,10,$3,'',$4)`, [uuid(44), trip, today, uuid(34)], /income and transfers/);
await bad('cannot withdraw more than saved', A, `select * from public.add_goal_contribution($1,$2,-9999999,$3,'',null)`, [uuid(45), trip, today], /at most/);
await as(A, `select public.delete_transaction($1, 1, 'op-del-sal')`, [uuid(32)]);
await as(A, `select public.delete_transaction($1, 1, 'op-del-sal1')`, [uuid(31)]);
check('contribution of a deleted transaction stops counting', (await saved(trip)) === 500000);
r = await as(A, `select * from public.add_goal_contribution($1,$2,4500000,$3,'big',null)`, [uuid(46), trip, today]);
check('reaching the target marks it achieved + one notification', r.ok && (await one(A, `select achieved_at is not null a from public.savings_goals where id = $1`, [trip])).a === true && (await notes('goal_achieved')) === 1, r.error);
await as(A, `select public.delete_goal_contribution($1)`, [uuid(46)]);
await as(A, `select * from public.add_goal_contribution($1,$2,4500000,$3,'again',null)`, [uuid(47), trip, today]);
check('achieving again does not notify twice', (await notes('goal_achieved')) === 1);
const g = await one(A, `select version from public.savings_goals where id = $1`, [trip]);
r = await as(A, `select * from public.save_goal($1,'Trip to Goa','INR',9000000,null,null,'',0,$2,'op-goal-edit')`, [trip, g.version]);
check('raising the target clears achieved', r.ok && r.rows[0].achieved_at === null, r.error);
await bad('goal currency locked once it has contributions', A, `select * from public.save_goal($1,'Trip','USD',9000000,null,null,'',0,$2,'op-goal-usd')`, [trip, r.rows?.[0]?.version], /currency/);
await as(A, `select public.delete_goal($1,'op-goal-del')`, [trip]);
check('deleted goal keeps its contribution history', Number((await one(A, `select count(*)::int n from public.goal_contributions where goal_id = $1`, [trip])).n) > 0);
await bad('no contributions to a deleted goal', A, `select * from public.add_goal_contribution($1,$2,10,$3,'',null)`, [uuid(48), trip, today], /not found/);
r = await as(B, `select count(*)::int n from public.savings_goals`);
check('another user sees none of these goals or budgets (#17)', r.rows[0].n === 0 && (await as(B, `select count(*)::int n from public.category_budgets`)).rows[0].n === 0);
await bad('another user cannot contribute to my goal', B, `select * from public.add_goal_contribution($1,$2,10,$3,'',null)`, [uuid(49), uuid(21), today], /not found/);

// ---------- Phase 5: credit cards ----------
const card = uuid(51);
r = await as(A, `select * from public.create_credit_card($1,'HDFC Regalia','INR',20000000,300000,10,25,'','op-card')`, [card]);
check('create card with ₹2,00,000 limit and ₹3,000 outstanding', r.ok && (await balance(card)) === -300000, r.error);
await as(A, `select * from public.create_credit_card($1,'HDFC Regalia','INR',20000000,300000,10,25,'','op-card')`, [card]);
check('card create replay is a no-op', (await balance(card)) === -300000);
const before = await totals();
r = await as(A, `select public.save_transaction($1,'expense',$2,150000,$3,'Shoes','',$4,'credit_card',null,'op-cc-1')`, [uuid(52), card, today, await cat('Shopping')]);
check('card purchase increases outstanding (#4)', r.ok && (await balance(card)) === -450000, r.error);
const afterPurchase = await totals();
check('card purchase counts as expense exactly once (#5)', afterPurchase['expense:INR'] - (before['expense:INR'] ?? 0) === 150000);
await bad('card purchase needs Credit Card as method', A, `select public.save_transaction($1,'expense',$2,100,$3,'x','',$4,'upi',null,'op-cc-x')`, [uuid(53), card, today, food], /Credit Card/);
await bad('Credit Card method needs a card account', A, `select public.save_transaction($1,'expense',$2,100,$3,'x','',$4,'credit_card',null,'op-cc-y')`, [uuid(54), bank, today, food], /credit cards/);
await bad('income into a card refused', A, `select public.save_transaction($1,'income',$2,100,$3,'x','',$4,null,null,'op-cc-z')`, [uuid(55), card, today, salary], /refunds/);
await bad('transfers to a card refused (use card payment)', A, `select public.save_transfer($1,$2,$3,100,100,null,$4,'','',null,'op-cc-t')`, [uuid(56), bank, card, today], /Credit card payments/);

const bankBefore = await balance(bank);
r = await as(A, `select public.pay_credit_card($1,$2,$3,200000,null,$4,'',null,'op-pay-1')`, [uuid(57), card, bank, today]);
check('payment decreases bank balance (#6)', r.ok && (await balance(bank)) === bankBefore - 200000, r.error);
check('payment decreases outstanding (#7)', (await balance(card)) === -250000);
const afterPay = await totals();
check('payment is not another expense or income (#8)', afterPay['expense:INR'] === afterPurchase['expense:INR'] && afterPay['income:INR'] === afterPurchase['income:INR']);
await as(A, `select public.pay_credit_card($1,$2,$3,200000,null,$4,'',null,'op-pay-1')`, [uuid(57), card, bank, today]);
check('payment replay applied once', (await balance(card)) === -250000);
await bad('payment above outstanding refused', A, `select public.pay_credit_card($1,$2,$3,250001,null,$4,'',null,'op-pay-2')`, [uuid(58), card, bank, today], /outstanding/);
r = await as(A, `select public.pay_credit_card($1,$2,$3,250000,null,$4,'',null,'op-pay-3')`, [uuid(58), card, cash, today]);
check('full payment clears the card (partial + full supported)', r.ok && (await balance(card)) === 0, r.error);
r = await as(A, `select public.pay_credit_card($1,$2,$3,50000,null,$4,'',1,'op-pay-edit')`, [uuid(57), card, bank, today]);
check('editing a payment to a lower amount works', r.ok && (await balance(card)) === -150000, r.error);
check('original purchase preserved', (await one(A, `select kind from public.transaction_list where id = $1`, [uuid(52)])).kind === 'expense');
r = await as(A, `select kind, primary_account_id, counter_account_id from public.transaction_list where id = $1`, [uuid(58)]);
check('payment listed with source → card', r.rows[0]?.kind === 'card_payment' && r.rows[0].primary_account_id === cash && r.rows[0].counter_account_id === card);
r = await as(A, `select * from public.update_credit_card($1,'Regalia',25000000,12,28,'note',1,'op-card-upd')`, [card]);
check('update card limit and dates', r.ok && Number((await one(A, `select credit_limit_minor from public.credit_card_details where account_id = $1`, [card])).credit_limit_minor) === 25000000, r.error);
check('card details private to owner (#17)', (await as(B, `select count(*)::int n from public.credit_card_details`)).rows[0].n === 0);
r = await as(A, `select kind, sum(total_minor)::bigint t from public.ledger_summary(null, null, 'month') group by kind order by kind`);
check('ledger_summary counts the card purchase, never payments or transfers', r.ok && Number(r.rows.find((x) => x.kind === 'expense').t) === afterPay['expense:INR'], JSON.stringify(r.rows));

// ---------- Phase 7: schedules ----------
const occ = async (start, freq, anchor, n) => (await db.query(`select public._occurrence($1::date,$2,$3,$4)::text d`, [start, freq, anchor, n])).rows[0].d;
check('monthly on the 31st falls back to Feb 28', (await occ('2027-01-31', 'monthly', 31, 1)) === '2027-02-28');
check('…and returns to the 31st in March', (await occ('2027-01-31', 'monthly', 31, 2)) === '2027-03-31');
check('yearly on Feb 29 → Feb 28 next year', (await occ('2028-02-29', 'yearly', 29, 1)) === '2029-02-28');
check('weekly adds 7 days', (await occ('2026-12-20', 'weekly', 20, 3)) === '2027-01-10');

const ds = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d);
await as(A, `select public.save_transaction($1,'income',$2,5000000,$3,'Top up','',$4,'bank',null,'op-inc-3')`, [uuid(60), bank, today, salary]);
const rent = uuid(61);
r = await as(A, `select * from public.save_schedule($1,'Rent','expense',100000,$2,$3,'Monthly rent','bank',null,'daily',$4,null,'Asia/Kolkata',null,'op-s-1')`, [rent, bank, bills, today]);
check('create daily autopay starting today', r.ok && ds(r.rows[0].next_run_on) === today, r.error);
await bad('autopay needs an eligible account for its method', A, `select * from public.save_schedule($1,'X','expense',100,$2,$3,'','bank',null,'daily',$4,null,'UTC',null,'op-s-x')`, [uuid(62), cash, bills, today], /bank account/);
await bad('unknown time zone refused', A, `select * from public.save_schedule($1,'X','expense',100,$2,$3,'','bank',null,'daily',$4,null,'Mars/Base',null,'op-s-y')`, [uuid(63), bank, bills, today], /time zone/);

// Simulate missed days: move the schedule 3 days into the past (as the owner).
await db.exec(`update public.recurring_schedules set start_on = start_on - 3, anchor_day = extract(day from start_on - 3), next_run_on = next_run_on - 3 where id = '${rent}'`);
const bankBeforeRent = await balance(bank);
r = await as(A, `select public.catch_up_schedules() n`);
check('catch-up runs every missed date (4 runs: 3 missed + today)', r.ok && r.rows[0].n === 4, r.error ?? JSON.stringify(r.rows));
check('autopay deducted 4 × ₹1,000 from the account', (await balance(bank)) === bankBeforeRent - 400000);
r = await as(A, `select public.catch_up_schedules() n`);
const again = await db.query(`select public.process_due_schedules() n`);
check('recurring operations do not execute twice (#14: app + server job again)', r.rows[0].n === 0 && again.rows[0].n === 0 && (await balance(bank)) === bankBeforeRent - 400000);
check('one transaction per date (unique idempotency key)', Number((await one(A, `select count(*)::int n from public.transactions where recurring_schedule_id = $1`, [rent])).n) === 4);
check('one notification per executed date', (await notes('autopay_executed')) === 4);
const s = await one(A, `select next_run_on::text n, occurrence_index i from public.recurring_schedules where id = $1`, [rent]);
check('next run is tomorrow', s.n > today, JSON.stringify(s));

// Unaffordable autopay: fails, is recorded and notified, nothing deducted.
const big = uuid(64);
await as(A, `select * from public.save_schedule($1,'Car EMI','expense',999999999,$2,$3,'EMI','cash',null,'monthly',$4,null,'UTC',null,'op-s-2')`, [big, cash, bills, today]);
const cashBefore = await balance(cash);
await as(A, `select public.catch_up_schedules()`);
check('unaffordable autopay does not deduct', (await balance(cash)) === cashBefore);
check('…records a failed run', (await one(A, `select status, message from public.recurring_runs where schedule_id = $1`, [big]))?.status === 'failed');
check('…and notifies once', (await notes('autopay_failed')) === 1);
await as(A, `select public.catch_up_schedules()`);
check('failed run not retried / re-notified', (await notes('autopay_failed')) === 1);

// Recurring income with a goal: income + contribution.
const goal2 = uuid(71);
await as(A, `select * from public.save_goal($1,'Emergency fund','INR',10000000,$2,$3,'',0,null,'op-g2')`, [goal2, today, bank]);
const sip = uuid(72);
r = await as(A, `select * from public.save_schedule($1,'Freelance retainer','income',300000,$2,$3,'Retainer',null,$4,'monthly',$5,null,'UTC',null,'op-s-3')`, [sip, bank, await cat('Freelance'), goal2, today]);
check('create recurring income linked to a goal', r.ok, r.error);
await as(A, `select public.catch_up_schedules()`);
check('recurring income created + notified', (await notes('recurring_income')) === 1);
check('…and counted toward the goal', (await saved(goal2)) === 300000);
check('goal due soon reminder sent once', (await notes('goal_due_soon')) === 1);
await as(A, `select public.catch_up_schedules()`);
check('reminders are not duplicated', (await notes('goal_due_soon')) === 1);

// Pause / resume / edit / delete
let v = (await one(A, `select version from public.recurring_schedules where id = $1`, [rent])).version;
r = await as(A, `select * from public.set_schedule_status($1,'paused',$2,'op-p')`, [rent, v]);
check('pause', r.ok && r.rows[0].status === 'paused', r.error);
await db.exec(`update public.recurring_schedules set next_run_on = next_run_on - 5 where id = '${rent}'`);
r = await as(A, `select public.catch_up_schedules() n`);
check('paused schedule does not run', r.rows[0].n === 0);
v = (await one(A, `select version from public.recurring_schedules where id = $1`, [rent])).version;
r = await as(A, `select * from public.set_schedule_status($1,'active',$2,'op-r')`, [rent, v]);
check('resume skips the paused dates (next run ≥ today)', r.ok && ds(r.rows[0].next_run_on) >= today, r.error);
v = r.rows[0].version;
r = await as(A, `select * from public.save_schedule($1,'Rent','expense',120000,$2,$3,'Monthly rent','bank',null,'monthly',$4,null,'Asia/Kolkata',$5,'op-s-edit')`, [rent, bank, bills, today, v]);
check('edit amount + frequency', r.ok && Number(r.rows[0].amount_minor) === 120000 && r.rows[0].frequency === 'monthly', r.error);
r = await as(A, `select * from public.save_schedule($1,'Rent','expense',120000,$2,$3,'Monthly rent','bank',null,'monthly',$4,null,'Asia/Kolkata',1,'op-s-stale')`, [rent, bank, bills, today]);
check('stale schedule edit rejected (40001)', !r.ok && r.code === '40001', r.error);
await as(A, `select public.delete_schedule($1,'op-s-del')`, [rent]);
check('deleted schedule keeps its transactions', Number((await one(A, `select count(*)::int n from public.transaction_list where id in (select id from public.transactions where recurring_schedule_id = $1)`, [rent])).n) === 4);
r = await as(A, `select public.process_due_schedules()`);
check('server job is not callable by clients', !r.ok);
check('another user sees no schedules or runs (#17)', (await as(B, `select (select count(*) from public.recurring_schedules)::int + (select count(*) from public.recurring_runs)::int n`)).rows[0].n === 0);
r = await as(B, `select public.catch_up_schedules() n`);
check('another user\'s catch-up never runs my schedules', r.ok && r.rows[0].n === 0);

// Card due reminder
await as(A, `select public.save_transaction($1,'expense',$2,1000,$3,'Coffee','',$4,'credit_card',null,'op-cc-2')`, [uuid(59), card, today, food]);
const dueDay = Number(today.slice(8, 10));
const cv = (await one(A, `select version from public.accounts where id = $1`, [card])).version;
await as(A, `select * from public.update_credit_card($1,'Regalia',25000000,null,$2,'',$3,'op-card-due')`, [card, Math.min(dueDay + 1, 28) < dueDay ? dueDay : Math.min(dueDay + 1, 31), cv]);
await as(A, `select public.catch_up_schedules()`);
check('card payment due reminder sent', (await notes('card_due')) === 1);

// ---------- cascade ----------
await db.exec(`delete from auth.users where id = '${A}'`);
const left = await db.query(`select (select count(*) from public.recurring_schedules where user_id = '${A}')::int + (select count(*) from public.savings_goals where user_id = '${A}')::int + (select count(*) from public.credit_card_details where user_id = '${A}')::int n`);
check('deleting a user removes schedules, goals and cards', left.rows[0].n === 0);

console.log(results.join('\n'));
console.log(`\n${results.filter((l) => l.startsWith('PASS')).length}/${results.length} passed`);
