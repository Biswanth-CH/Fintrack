// SQL checks for upgrading a FinTrack that is already in use (Phases 10 and 11): existing data is
// unchanged, account activity comes in one request, reminders still work, and a Google sign-in or a
// linked Google identity gets the right profile. PGlite with stand-in Supabase schemas. To run:
//   node phase11.check.mjs <FinTrack/supabase/migrations folder>
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const files = readdirSync(dir).filter((f) => f.endsWith('.sql') && f < '20261223').sort();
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
const isNew = (file) => file >= '20261222';
const apply = async (list) => { for (const file of list) await db.exec(readFileSync(join(dir, file), 'utf8')); };
await apply(files.filter((file) => !isNew(file)));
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


const cash = (await one(A, 'select id from public.accounts where is_default_cash')).id;
const cashB = (await one(B, 'select id from public.accounts where is_default_cash')).id;
const cat = async (uid, name) => (await one(uid, 'select id from public.categories where name = $1', [name])).id;
const must = async (uid, sql, params) => { const r = await as(uid, sql, params); if (!r.ok) throw new Error(sql + ': ' + r.error); return r.rows; };
let n = 0;
const spend = async (uid, account, category, amount, method, day) => {
  n += 1;
  await must(uid, "select public.save_transaction($1, 'expense', $2, $3, $4::date, $5, '', $6, $7, null, $8)", [uuid(n), account, amount, day, 'Item ' + n, category, method, 'op-' + n]);
  return uuid(n);
};
// ---------- A FinTrack in use before the upgrade ----------
const food = await cat(A, 'Food');
const cards = [uuid(901), uuid(902)];
for (const id of cards) await must(A, "select public.create_credit_card($1, $2, 'INR', 10000000, 0, null, extract(day from current_date)::int, '', $2)", [id, 'Card ' + id.slice(-1)]);
for (let i = 0; i < 6; i += 1) await spend(A, cash, food, 1000 + i, 'cash', '2026-12-0' + (i + 1));
for (let i = 0; i < 5; i += 1) await spend(A, cards[0], food, 2000 + i, 'credit_card', '2026-11-1' + i);
for (let i = 0; i < 2; i += 1) await spend(A, cards[1], food, 3000 + i, 'credit_card', '2026-10-1' + i);
const theirs = await spend(B, cashB, await cat(B, 'Food'), 777, 'cash', '2026-12-05');
await must(A, "select public.set_budget($1, $2, 'fixed', 50000, null, 'INR', null, 'b')", [uuid(500), food]);
await must(A, "select public.save_goal($1, 'Trip', 'INR', 100000, null, null, '', 25000, null, 'g')", [uuid(501)]);
const TABLES = ['profiles', 'accounts', 'transactions', 'ledger_entries', 'categories', 'category_budgets', 'savings_goals', 'goal_contributions', 'credit_card_details', 'recurring_schedules', 'notifications'];
const contents = async () => {
  const all = {};
  for (const table of TABLES) all[table] = (await db.query('select to_jsonb(t) - \'last_operation_id\' as row from public.' + table + ' t order by 1')).rows.map((r) => JSON.stringify(r.row));
  all.balances = (await db.query('select account_id, balance_minor from public.account_balances order by 1')).rows.map((r) => JSON.stringify(r, (_k, v) => (typeof v === 'bigint' ? String(v) : v)));
  return JSON.stringify(all);
};
const policies = async () => JSON.stringify((await db.query("select tablename, policyname, qual, with_check from pg_policies where schemaname = 'public' and tablename <> 'user_preferences' order by 1, 2")).rows);
const before = await contents();
const policiesBefore = await policies();
await apply(files.filter(isNew));
check('the upgrade changes no existing row or balance', (await contents()) === before);
await apply(files.filter(isNew));
check('…also when it runs twice', (await contents()) === before);
check('existing row-level security policies are unchanged', (await policies()) === policiesBefore);
const open = (await db.query("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity")).rows;
check('row-level security is on for every table', open.length === 0, JSON.stringify(open));

// ---------- Account activity in one request ----------
const recent = (uid, ids, limit) => must(uid, 'select * from public.recent_account_transactions($1::uuid[], $2)', [ids, limit]);
const single = async (id, limit) => (await must(A, 'select id from public.transaction_list where primary_account_id = $1 or counter_account_id = $1 order by occurred_on desc, created_at desc limit $2', [id, limit])).map((r) => r.id);
let rows = await recent(A, cards, 3);
const expected = [...(await single(cards[0], 3)), ...(await single(cards[1], 3))];
check('same rows as one request per card', rows.length === 5 && expected.every((id) => rows.some((r) => r.id === id)), rows.length + ' rows');
check('newest first', rows.every((r, i) => i === 0 || rows[i - 1].occurred_on >= r.occurred_on));
await must(A, "select public.pay_credit_card(p_id => $1, p_card_id => $2, p_from_account_id => $3, p_amount_minor => 100, p_from_amount_minor => 100, p_occurred_on => current_date, p_notes => '', p_expected_version => null, p_operation_id => 'pay')", [uuid(700), cards[0], cash]).catch((e) => check('card payment for the test', false, e.message));
rows = await recent(A, [cards[0], cash], 5);
check('a payment between two listed accounts appears once', rows.filter((r) => r.id === uuid(700)).length === 1);
check('another person’s account returns nothing', (await recent(A, [cashB], 5)).length === 0 && (await recent(B, cards, 5)).length === 0 && (await recent(B, [cashB], 5))[0].id === theirs);

// ---------- Reminders ----------
await db.query('delete from public.notifications where kind = \'card_due\'');
await must(A, 'select public.catch_up_schedules()');
const due = (await must(A, "select entity_id, body from public.notifications where kind = 'card_due' order by body")).map((r) => r.entity_id);
check('one reminder for each card that has something due', due.length === 2 && cards.every((id) => due.includes(id)), JSON.stringify(due));
check('a signed-in person cannot call the reminder job', !(await as(A, 'select public._send_reminders($1)', [B])).ok);

// ---------- Google ----------
const G = '33333333-3333-4333-8333-333333333333';
await db.query('insert into auth.users (id, raw_user_meta_data) values ($1, $2)', [G, JSON.stringify({ iss: 'https://accounts.google.com', full_name: 'Gita Rao', name: 'Gita Rao', email_verified: true })]);
check('a first Google sign-in gets a profile, Cash and categories', (await one(G, 'select full_name from public.profiles')).full_name === 'Gita Rao' && (await must(G, 'select 1 from public.accounts')).length === 1 && (await must(G, 'select 1 from public.categories')).length === 12);
const ofA = await contents();
await db.query('update auth.users set raw_user_meta_data = raw_user_meta_data || $2 where id = $1', [A, JSON.stringify({ full_name: 'Other Name', avatar_url: 'https://example.test/a.png' })]);
check('linking Google to an account changes none of its data', (await contents()) === ofA);

console.log(results.join('\n'));
process.exit(results.some((line) => line.startsWith('FAIL')) ? 1 : 0);
