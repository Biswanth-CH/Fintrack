// SQL checks of migrations Phase 0–3 in PGlite (in-process Postgres) with stand-in Supabase
// auth/storage schemas. Not part of npm test (PGlite is not a project dependency). To run:
//   npm i @electric-sql/pglite@0.3   (in a scratch folder), copy this file there, then
//   node phase1to3.check.mjs <FinTrack/supabase/migrations folder>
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
  insert into auth.users (id) values ('${B}');
`);

// Each file twice in a row: running one again must be harmless.
for (const file of files) for (const pass of [1, 2]) await db.exec(readFileSync(join(dir, file), 'utf8'));
check(`all ${files.length} migrations apply twice (idempotent)`, true);

await db.exec(`insert into auth.users (id, raw_user_meta_data) values ('${A}', '{"full_name":"Asha"}')`);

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
const balance = async (uid, account) => Number((await as(uid, `select balance_minor from public.account_balances where account_id = $1`, [account])).rows[0]?.balance_minor);
const totals = async (uid) => {
  const r = await as(uid, `select kind, currency, total_minor from public.period_totals('2000-01-01', '2100-01-01')`);
  return Object.fromEntries(r.rows.map((x) => [`${x.kind}:${x.currency}`, Number(x.total_minor)]));
};

// ---- defaults ----
let r = await as(A, `select id, name, kind, currency, is_default_cash from public.accounts`);
const cash = r.rows.find((x) => x.is_default_cash);
check('new user gets exactly one Cash account in INR', r.rows.length === 1 && cash?.name === 'Cash' && cash.currency === 'INR');
r = await as(B, `select count(*)::int n from public.accounts where is_default_cash`);
check('existing user is backfilled with Cash', r.rows[0].n === 1);
r = await as(A, `select kind, count(*)::int n from public.categories group by kind order by kind`);
check('default categories seeded (7 expense, 5 income)', JSON.stringify(r.rows) === JSON.stringify([{ kind: 'expense', n: 7 }, { kind: 'income', n: 5 }]), JSON.stringify(r.rows));
const cat = async (uid, name) => (await as(uid, `select id from public.categories where name = $1`, [name])).rows[0].id;
const food = await cat(A, 'Food');
const salary = await cat(A, 'Salary');

// ---- accounts ----
const bank = uuid(1), usd = uuid(2), wallet = uuid(3);
r = await as(A, `select * from public.create_account($1, 'HDFC Bank', 'bank', 'INR', 5000000, 'op-acc-1')`, [bank]);
check('create bank account with ₹50,000 opening balance', r.ok, r.error);
r = await as(A, `select * from public.create_account($1, 'HDFC Bank', 'bank', 'INR', 5000000, 'op-acc-1')`, [bank]);
check('create replay returns the same account', r.ok, r.error);
check('replayed create does not double the opening balance', (await balance(A, bank)) === 5000000);
r = await as(A, `select * from public.create_account($1, 'hdfc bank ', 'bank', 'INR', 0, 'op-acc-dup')`, [uuid(99)]);
check('duplicate active account name rejected', !r.ok && /already have an account/.test(r.error), r.error);
await as(A, `select * from public.create_account($1, 'US Account', 'bank', 'USD', 50000, 'op-acc-2')`, [usd]);
await as(A, `select * from public.create_account($1, 'Paytm', 'wallet', 'INR', 0, 'op-acc-3')`, [wallet]);
r = await as(A, `select * from public.create_account($1, 'Card', 'credit_card', 'INR', 0, 'op-acc-4')`, [uuid(4)]);
check('credit card accounts not creatable here yet', !r.ok);
r = await as(A, `select count(*)::int n from public.notifications where kind = 'account_created'`);
check('account creation notifies once per account (3)', r.rows[0].n === 3, JSON.stringify(r.rows));

// ---- direct writes are impossible ----
r = await as(A, `insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency) values ($1, $2, $3, 1, 'INR')`, [A, uuid(50), bank]);
check('client cannot insert ledger entries directly', !r.ok);
r = await as(A, `update public.accounts set name = 'x' where id = $1`, [bank]);
check('client cannot update accounts directly', !r.ok);
r = await as(A, `delete from public.accounts where id = $1`, [cash.id]);
check('client cannot delete accounts directly', !r.ok);

// ---- spec 1/2/3: income & expenses ----
r = await as(A, `select * from public.save_transaction($1, 'expense', $2, 25000, '2026-12-10', 'Lunch', '', $3, 'cash', null, 'op-tx-1')`, [uuid(10), cash.id, food]);
check('cash expense saved', r.ok, r.error);
check('1. cash expense decreases Cash (−₹250)', (await balance(A, cash.id)) === -25000);
await as(A, `select * from public.save_transaction($1, 'expense', $2, 100000, '2026-12-11', 'Groceries', '', $3, 'upi', null, 'op-tx-2')`, [uuid(11), bank, food]);
check('2. UPI expense decreases the selected bank (₹50,000 → ₹49,000)', (await balance(A, bank)) === 4900000);
await as(A, `select * from public.save_transaction($1, 'income', $2, 10000000, '2026-12-01', 'December salary', '', $3, 'bank', null, 'op-tx-3')`, [uuid(12), bank, salary]);
check('3. income increases the selected account (+₹1,00,000)', (await balance(A, bank)) === 14900000);

r = await as(A, `select * from public.save_transaction($1, 'expense', $2, 25000, '2026-12-10', 'Lunch', '', $3, 'cash', null, 'op-tx-1')`, [uuid(10), cash.id, food]);
check('retried save (same operation) applies once', r.ok && (await balance(A, cash.id)) === -25000, r.error);

// ---- validation ----
const bad = async (label, sql, params, pattern) => {
  const res = await as(A, sql, params);
  check(label, !res.ok && (!pattern || pattern.test(res.error)), res.error ?? 'was accepted');
};
await bad('rejects zero amount', `select public.save_transaction($1,'expense',$2,0,'2026-12-10','x','',null,'cash',null,'op-bad-1')`, [uuid(20), cash.id], /greater than zero/);
await bad('rejects negative amount', `select public.save_transaction($1,'expense',$2,-5,'2026-12-10','x','',null,'cash',null,'op-bad-2')`, [uuid(20), cash.id]);
await bad('Cash method requires a cash account', `select public.save_transaction($1,'expense',$2,100,'2026-12-10','x','',null,'cash',null,'op-bad-3')`, [uuid(20), bank], /cash account/);
await bad('Bank method requires a bank account', `select public.save_transaction($1,'expense',$2,100,'2026-12-10','x','',null,'bank',null,'op-bad-4')`, [uuid(20), wallet], /bank account/);
await bad('income category cannot be used for an expense', `select public.save_transaction($1,'expense',$2,100,'2026-12-10','x','',$3,'cash',null,'op-bad-5')`, [uuid(20), cash.id, salary], /is for income/);
await bad('cannot use another user’s account', `select public.save_transaction($1,'expense',(select id from public.accounts where user_id = '${B}' limit 1),100,'2026-12-10','x','',null,'cash',null,'op-bad-6')`, [uuid(20)]);
const bCash = (await db.query(`select id from public.accounts where user_id = '${B}'`)).rows[0].id;
r = await as(A, `select public.save_transaction($1,'expense',$2,100,'2026-12-10','x','',null,'cash',null,'op-bad-7')`, [uuid(21), bCash]);
check('17. cannot post to another user’s account by id', !r.ok, r.error);
r = await as(B, `select count(*)::int n from public.transaction_list`);
check('17. other user sees none of A’s transactions', r.rows[0].n === 0);
r = await as(B, `select * from public.update_account($1, 'Hacked', 'INR', 1, 'op-hack')`, [bank]);
check('17. other user cannot rename A’s account', !r.ok);
r = await as(B, `select * from public.delete_transaction($1, 1, 'op-hack-2')`, [uuid(10)]);
check('17. other user cannot delete A’s transaction', !r.ok);

// ---- transfers (spec 9/10) ----
const before = await totals(A);
r = await as(A, `select * from public.save_transfer($1, $2, $3, 500000, 500000, null, '2026-12-12', 'To wallet', '', null, 'op-tr-1')`, [uuid(30), bank, wallet]);
check('same-currency transfer saved', r.ok, r.error);
check('9. transfer decreases source and increases destination', (await balance(A, bank)) === 14400000 && (await balance(A, wallet)) === 500000);
check('10. transfers do not change income / expense totals', JSON.stringify(await totals(A)) === JSON.stringify(before));
await bad('same-currency transfer needs equal sides', `select public.save_transfer($1,$2,$3,500,400,null,'2026-12-12','x','',null,'op-tr-bad')`, [uuid(31), bank, wallet], /equal/);
await bad('cross-currency transfer needs a rate', `select public.save_transfer($1,$2,$3,10000,830000,null,'2026-12-12','x','',null,'op-tr-bad2')`, [uuid(31), usd, bank], /exchange rate/);
r = await as(A, `select * from public.save_transfer($1, $2, $3, 10000, 831234, '83.1234', '2026-12-12', 'USD to INR', '', null, 'op-tr-2')`, [uuid(31), usd, bank]);
check('cross-currency transfer records both amounts and the rate', r.ok && Number(r.rows[0].transfer_rate) === 83.1234 && (await balance(A, usd)) === 40000 && (await balance(A, bank)) === 15231234, r.error);

// ---- edit / delete keep balances consistent ----
let t = (await as(A, `select version from public.transactions where id = $1`, [uuid(11)])).rows[0];
r = await as(A, `select * from public.save_transaction($1, 'expense', $2, 30000, '2026-12-11', 'Groceries', '', $3, 'upi', $4, 'op-edit-1')`, [uuid(11), wallet, food, t.version]);
check('edit moves the expense to another account and amount', r.ok && (await balance(A, bank)) === 15331234 && (await balance(A, wallet)) === 470000, r.error);
r = await as(A, `select * from public.save_transaction($1, 'expense', $2, 99, '2026-12-11', 'Stale', '', $3, 'upi', $4, 'op-edit-2')`, [uuid(11), wallet, food, t.version]);
check('stale edit (old version) is rejected as a conflict', !r.ok && r.code === '40001', r.error);
r = await as(A, `select count(*)::int n from public.ledger_entries where transaction_id = $1`, [uuid(11)]);
check('an edited transaction keeps exactly one entry', r.rows[0].n === 1);
t = (await as(A, `select version from public.transactions where id = $1`, [uuid(10)])).rows[0];
r = await as(A, `select * from public.delete_transaction($1, $2, 'op-del-1')`, [uuid(10), t.version]);
check('delete restores the Cash balance', r.ok && (await balance(A, cash.id)) === 0, r.error);
r = await as(A, `select * from public.delete_transaction($1, $2, 'op-del-1')`, [uuid(10), t.version]);
check('repeated delete is a no-op', r.ok);
r = await as(A, `select deleted_at is not null as gone from public.transactions where id = $1`, [uuid(10)]);
check('deleted transactions are kept (soft delete) for history', r.rows[0].gone === true);
check('deleted expense leaves the totals', (await totals(A))['expense:INR'] === 30000);

// ---- history view ----
r = await as(A, `select kind, primary_account_name, counter_account_name, abs_amount_minor from public.transaction_list where id = $1`, [uuid(30)]);
check('history view shows both sides of a transfer', r.rows[0]?.primary_account_name === 'HDFC Bank' && r.rows[0]?.counter_account_name === 'Paytm' && Number(r.rows[0].abs_amount_minor) === 500000, JSON.stringify(r.rows));
r = await as(A, `select count(*)::int n from public.transaction_list where search_text like '%groceries%'`);
check('history search text covers description', r.rows[0].n === 1);
r = await as(A, `select count(*)::int n from public.transaction_list where search_text like '%paytm%'`);
check('history search text covers account names', r.rows[0].n >= 2);

// ---- categories ----
r = await as(A, `insert into public.categories (id, kind, name, icon) values ($1, 'expense', 'Pets', 'paw-print') returning *`, [uuid(60)]);
check('user can add a custom category', r.ok, r.error);
r = await as(A, `insert into public.categories (kind, name, icon) values ('expense', 'food', 'circle')`);
check('duplicate category name rejected', !r.ok);
r = await as(A, `insert into public.categories (kind, name, icon, user_id) values ('expense', 'Sneaky', 'circle', $1)`, [B]);
check('cannot create a category for another user', !r.ok);
r = await as(A, `delete from public.categories where id = $1`, [uuid(60)]);
check('categories cannot be hard-deleted', !r.ok);
r = await as(A, `update public.categories set archived_at = now() where id = $1`, [food]);
r = await as(A, `select category_name from public.transaction_list where id = $1`, [uuid(11)]);
check('archiving a category keeps history labels', r.rows[0]?.category_name === 'Food');

// ---- account rules (spec 18/19) ----
r = await as(A, `select public.remove_account($1, 'op-rm-cash')`, [cash.id]);
check('18. Cash cannot be removed', !r.ok && /Cash/.test(r.error), r.error);
r = await as(A, `update public.profiles set base_currency = 'USD' where id = $1`, [A]);
r = await as(A, `select primary_amount_minor, primary_currency from public.transaction_list where id = $1`, [uuid(12)]);
check('19. base-currency change leaves stored amounts unchanged', Number(r.rows[0].primary_amount_minor) === 10000000 && r.rows[0].primary_currency === 'INR');
let acc = (await as(A, `select version from public.accounts where id = $1`, [bank])).rows[0];
r = await as(A, `select * from public.update_account($1, 'HDFC Bank', 'USD', $2, 'op-cur-1')`, [bank, acc.version]);
check('currency of an account with transactions cannot change', !r.ok && /currency/.test(r.error), r.error);
const fresh = uuid(5);
await as(A, `select * from public.create_account($1, 'Empty', 'bank', 'INR', 0, 'op-acc-5')`, [fresh]);
acc = (await as(A, `select version from public.accounts where id = $1`, [fresh])).rows[0];
r = await as(A, `select * from public.update_account($1, 'Empty EUR', 'EUR', $2, 'op-cur-2')`, [fresh, acc.version]);
check('currency of an unused account can change', r.ok && r.rows[0].currency === 'EUR', r.error);
r = await as(A, `select * from public.adjust_account_balance($1, 15000000, 'Statement', 'op-adj-1')`, [bank]);
check('balance adjustment is recorded as a transaction', r.ok && r.rows[0].kind === 'adjustment' && (await balance(A, bank)) === 15000000, r.error);
r = await as(A, `select * from public.adjust_account_balance($1, 15000000, 'Statement', 'op-adj-1')`, [bank]);
check('repeated adjustment is a no-op', r.ok && (await balance(A, bank)) === 15000000);
check('adjustments are not income or expense', (await totals(A))['income:INR'] === 10000000);
r = await as(A, `select public.remove_account($1, 'op-rm-1')`, [bank]);
check('account holding money cannot be removed', !r.ok && /still holds money/.test(r.error), r.error);
r = await as(A, `select public.remove_account($1, 'op-rm-2')`, [fresh]);
check('unused account is deleted', r.ok && r.rows[0].remove_account === 'deleted', r.error);
await as(A, `select * from public.adjust_account_balance($1, 0, '', 'op-adj-2')`, [wallet]);
r = await as(A, `select public.remove_account($1, 'op-rm-3')`, [wallet]);
check('zero-balance account with history is archived, not deleted', r.ok && r.rows[0].remove_account === 'archived', r.error);
r = await as(A, `select count(*)::int n from public.ledger_entries where account_id = $1`, [wallet]);
check('archived account keeps its history', r.rows[0].n > 0);
await bad('archived account takes no new transactions', `select public.save_transaction($1,'expense',$2,100,'2026-12-10','x','',null,'upi',null,'op-arch')`, [uuid(70), wallet], /removed/);

// ---- cascade ----
await db.exec(`delete from auth.users where id = '${A}'`);
const left = await db.query(`select (select count(*) from public.accounts where user_id = '${A}')::int a, (select count(*) from public.transactions where user_id = '${A}')::int t`);
check('deleting a user removes all their data (Cash included)', left.rows[0].a === 0 && left.rows[0].t === 0, JSON.stringify(left.rows));

console.log(results.join('\n'));
console.log(`\n${results.filter((l) => l.startsWith('PASS')).length}/${results.length} passed`);
