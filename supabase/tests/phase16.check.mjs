// SQL checks for subcategories and the custom report (Phases 16 and 17). To run:
//   node phase16.check.mjs <FinTrack/supabase/migrations folder>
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


const sub = (uid, n, category, name) => as(uid, 'select * from public.save_subcategory($1, $2, $3)', [uuid(n), category, name]);
const entry = (n, category, subId, amount, version, kind = 'expense') =>
  as(A, `select * from public.save_entry($1, $2, $3, $4, current_date, 'Item', '', $5, 'cash', $6, $7, $8)`, [uuid(n), kind, cash, amount, category, subId, version, `op-${++op}`]);
const row = (n) => one(A, 'select * from public.transaction_list where id = $1', [uuid(n)]);
const totals = async () => JSON.stringify((await as(A, `select category_name, total_minor from public.ledger_summary(null, null, 'month') order by 1`)).rows);
const bills = await catId(A, 'Bills');

await save(1, salary, 10_000_00, 'income');
let r = await sub(A, 401, food, '  Groceries ');
check('added, trimmed', r.ok && r.rows[0].name === 'Groceries' && r.rows[0].category_id === food, r.error);
r = await sub(A, 401, food, 'Groceries');
check('the same request again is fine', r.ok, r.error);
r = await sub(A, 402, food, 'groceries');
check('no two with one name in a category', !r.ok && r.code === '22023', r.error);
r = await sub(A, 402, bills, 'Groceries');
check('another category may use the name', r.ok, r.error);
check('a name is needed', !(await sub(A, 409, food, '  ')).ok && !(await sub(A, 409, food, 'x'.repeat(41))).ok);
check('not in someone else’s category', !(await sub(B, 410, food, 'Mine')).ok && !(await sub(A, 410, foodB, 'Mine')).ok);
check('not someone else’s subcategory', !(await sub(B, 401, foodB, 'Mine')).ok);
check('others can’t see it', (await as(B, 'select 1 from public.subcategories')).rows.length === 0);
check('no writing around the functions', !(await as(A, `insert into public.subcategories (id, user_id, category_id, name) values ($1, $2, $3, 'x')`, [uuid(411), A, food])).ok && !(await as(A, `update public.subcategories set name = 'x'`)).ok && !(await as(A, 'delete from public.subcategories')).ok);

await save(2, food, 500_00);
const before = await balance(cash);
const plain = await totals();
r = await entry(2, food, uuid(401), 500_00, 1);
check('put on a transaction', r.ok && r.rows[0].subcategory_id === uuid(401) && Number(r.rows[0].version) === 2, r.error);
check('totals and balance are the same as without', (await totals()) === plain && (await balance(cash)) === before);
check('history has it, and finds it', (await row(2)).subcategory_name === 'Groceries' && (await row(2)).search_text.includes('groceries'));
r = await entry(3, food, uuid(402), 10_00, null);
check('must be of the chosen category', !r.ok && r.code === '22023', r.error);
r = await as(A, `select * from public.save_transaction($1, 'expense', $2, 60000, current_date, 'Old app', '', $3, 'cash', 2, 'old-1')`, [uuid(2), cash, food]);
check('an edit from an older app keeps it', r.ok && r.rows[0].subcategory_id === uuid(401) && Number(r.rows[0].version) === 3, r.error);
r = await as(A, `select * from public.save_transaction($1, 'expense', $2, 60000, current_date, 'Old app', '', $3, 'cash', 2, 'old-1')`, [uuid(2), cash, food]);
check('and once only', r.ok && Number(r.rows[0].version) === 3, r.error);
r = await as(A, `select * from public.save_transaction($1, 'expense', $2, 60000, current_date, 'Old app', '', $3, 'cash', 3, 'old-2')`, [uuid(2), cash, bills]);
check('a new category takes it off', r.ok && r.rows[0].subcategory_id === null, r.error);
r = await entry(2, food, uuid(401), 600_00, 4);
r = await entry(2, food, null, 600_00, 5);
check('can be taken off', r.ok && r.rows[0].subcategory_id === null, r.error);
await entry(2, food, uuid(401), 600_00, 6);
r = await sub(A, 401, food, 'Supermarket');
check('a new name shows at once', r.ok && (await row(2)).subcategory_name === 'Supermarket', r.error);

const recurring = (n, category, subId, version, operation) => as(A, `select * from public.save_recurring($1, 'Plan', 'expense', 10000, $2, $3, '', 'cash', null, 'daily', current_date, null, 'UTC', $4, $5, $6)`, [uuid(n), cash, category, subId, version, operation]);
r = await recurring(500, food, uuid(401), null, 's1');
check('a recurring item can have one', r.ok && r.rows[0].subcategory_id === uuid(401) && r.rows[0].status === 'active', r.error);
r = await as(A, `select * from public.save_schedule($1, 'Plan b', 'expense', 10000, $2, $3, '', 'cash', null, 'daily', current_date, null, 'UTC', 1, 's2')`, [uuid(500), cash, food]);
check('an older app keeps it there too', r.ok && r.rows[0].subcategory_id === uuid(401) && r.rows[0].name === 'Plan b', r.error);
r = await as(A, `select * from public.save_schedule($1, 'Plain', 'expense', 100, $2, $3, '', 'cash', null, 'monthly', current_date + 9, null, 'UTC', null, 's3')`, [uuid(501), cash, food]);
check('an older app can still add one', r.ok && r.rows[0].subcategory_id === null, r.error);
await as(A, 'select public.catch_up_schedules()');
const made = (await as(A, 'select t.subcategory_id, t.category_id from public.transactions t where t.recurring_schedule_id = $1', [uuid(500)])).rows;
check('what it records has it', made.length === 1 && made[0].subcategory_id === uuid(401), JSON.stringify(made));

await sub(A, 403, food, 'Eating out');
await entry(4, food, uuid(403), 70_00, null);
const sums = await totals();
r = await as(A, 'select public.delete_subcategory($1)', [uuid(403)]);
check('deleted: transactions stay in the category', r.ok && (await row(4)).category_id === food && (await row(4)).subcategory_name === null && (await totals()) === sums, r.error);
check('twice is fine', (await as(A, 'select public.delete_subcategory($1)', [uuid(403)])).ok);
check('not someone else’s', !(await as(B, 'select public.delete_subcategory($1)', [uuid(401)])).ok);
check('a deleted one can’t be chosen', !(await entry(5, food, uuid(403), 1_00, null)).ok);
r = await entry(4, food, uuid(403), 80_00, 1);
check('but an edit of its transaction goes through', r.ok, r.error);
check('its name is free again', (await sub(A, 404, food, 'Eating out')).ok);

// Moving Food into Bills: "Eating out" moves along, "Groceries" is joined with the one Bills has.
await sub(A, 401, food, 'Groceries');
await entry(6, food, uuid(404), 5_00, null);
const count = Number((await usage(A, food)).split('/')[0]);
r = await remove(A, food, 'move', bills, null, 'm1');
check('moved', r.ok && Number(r.rows[0].n) === count, r.error);
check('joined by name', (await row(2)).category_id === bills && (await row(2)).subcategory_id === uuid(402));
check('moved along', (await row(6)).subcategory_id === uuid(404) && (await one(A, 'select category_id from public.subcategories where id = $1', [uuid(404)])).category_id === bills);
check('recurring items too', (await one(A, 'select subcategory_id from public.recurring_schedules where id = $1', [uuid(500)])).subcategory_id === uuid(402));
check('nothing is left behind', (await as(A, 'select 1 from public.subcategories where category_id = $1 and archived_at is null', [food])).rows.length === 0);
const n = Number((await usage(A, bills)).split('/')[0]);
r = await remove(A, bills, 'purge', null, n, 'p1');
check('deleting everything takes the subcategories', r.ok && (await as(A, 'select 1 from public.subcategories where archived_at is null')).rows.length === 0, r.error);
check('only the salary is left', (await balance(cash)) === 10_000_00);
check('not in a deleted category', !(await sub(A, 420, bills, 'Late')).ok);
// A category under another one, and back.
await db.exec(`insert into public.categories (id, user_id, kind, name, icon) values ('${uuid(600)}', '${A}', 'expense', 'Market', 'x'), ('${uuid(601)}', '${A}', 'expense', 'Protein powder', 'x')`);
const market = uuid(600), powder = uuid(601);
const under = (id, parent, operation, uid = A, n = 610) => as(uid, 'select public.category_to_subcategory($1, $2, $3, $4) as n', [id, parent, uuid(n), operation]);
const apart = (id, n, operation, uid = A) => as(uid, `select public.subcategory_to_category($1, $2, 'letter-p', $3) as n`, [id, uuid(n), operation]);
await sub(A, 602, powder, 'Whey');
await entry(20, powder, null, 100_00, null);
await entry(21, powder, uuid(602), 200_00, null);
await entry(22, market, null, 50_00, null);
await recurring(520, powder, null, null, 's9');
await as(A, `select public.set_budget($1, $2, 'fixed', 100000, null, 'INR', null, 'b9')`, [uuid(603), powder]);
const spent = async () => Object.fromEntries((await as(A, `select category_name, sum(total_minor) as n from public.ledger_summary(null, null, 'month') where kind = 'expense' group by 1`)).rows.map((each) => [each.category_name, Number(each.n)]));
const money = await balance(cash);
check('not under itself, another kind, or someone else’s', !(await under(powder, powder, 'c0')).ok && !(await under(powder, salary, 'c0')).ok && !(await under(powder, foodB, 'c0')).ok && !(await under(powder, market, 'c0', B)).ok);
check('a refusal changes nothing', (await row(20)).category_id === powder);
r = await under(powder, market, 'c1');
check('a category becomes a subcategory', r.ok && Number(r.rows[0].n) === 2, r.error);
check('the same request again is fine', (await under(powder, market, 'c1')).ok);
check('its past transactions count under the other one', JSON.stringify(await spent()) === JSON.stringify({ Market: 350_00 }) && (await balance(cash)) === money, JSON.stringify(await spent()));
check('and carry its name', (await row(20)).category_id === market && (await row(20)).category_name === 'Market' && (await row(20)).subcategory_name === 'Protein powder');
check('its own subcategory moves along', (await row(21)).subcategory_name === 'Whey' && (await row(21)).category_id === market);
check('others stay as they were', (await row(22)).subcategory_name === null);
check('recurring items follow', JSON.stringify(await one(A, 'select category_id, subcategory_id from public.recurring_schedules where id = $1', [uuid(520)])) === JSON.stringify({ category_id: market, subcategory_id: uuid(610) }));
check('its limit ends', (await as(A, 'select 1 from public.category_budgets where category_id = $1 and deleted_at is null', [powder])).rows.length === 0);
check('not someone else’s subcategory', !(await apart(uuid(610), 620, 'd0', B)).ok);
r = await apart(uuid(610), 620, 'd1');
check('and back: a category of its own', r.ok && Number(r.rows[0].n) === 1, r.error);
check('once', (await apart(uuid(610), 620, 'd1')).ok && !(await apart(uuid(610), 621, 'd2')).ok);
check('its transactions go with it, others stay', JSON.stringify(await spent()) === JSON.stringify({ Market: 250_00, 'Protein powder': 100_00 }) && (await row(20)).category_id === uuid(620) && (await row(20)).subcategory_id === null && (await balance(cash)) === money, JSON.stringify(await spent()));
check('recurring items too', (await one(A, 'select category_id from public.recurring_schedules where id = $1', [uuid(520)])).category_id === uuid(620));
await sub(A, 630, market, 'Protein powder');
await entry(23, market, uuid(630), 1_00, null);
check('not next to a category with the same name', !(await apart(uuid(630), 631, 'd3')).ok && (await row(23)).category_id === market);
r = await under(uuid(620), market, 'c2', A, 640);
check('one with the same name there is joined', r.ok && (await row(20)).subcategory_id === uuid(630) && (await as(A, 'select 1 from public.subcategories where archived_at is null and name = $1', ['Protein powder'])).rows.length === 1, r.error);

// The custom report.
const search = async (filters, sort = 'date', down = true, limit = 50, offset = 0, uid = A, zone = 'UTC') => {
  const answer = await as(uid, 'select public.search_transactions($1, $2, $3, $4, $5, $6) as x', [JSON.stringify(filters), sort, down, zone, limit, offset]);
  return answer.ok ? { ok: true, total: answer.rows[0].x.total, rows: answer.rows[0].x.rows } : answer;
};
const amounts = (found) => found.ok ? found.rows.map((each) => Number(each.primary_amount_minor)).join() : found.error;
await db.exec(`alter table public.transactions disable trigger user; update public.transactions set occurred_on = '2026-01-05', created_at = '2026-01-05T23:30:40Z' where id = '${uuid(22)}'; alter table public.transactions enable trigger user`);
const everything = await search({});
check('no filters: all of them, counted', everything.ok && everything.total === everything.rows.length && everything.total === (await as(A, 'select 1 from public.transaction_list')).rows.length, everything.error);
check('only one’s own', (await search({}, 'date', true, 50, 0, B)).total === (await as(B, 'select 1 from public.transaction_list')).rows.length);
check('amount range, without the sign, both ends included', amounts(await search({ amount: [{ from: '50', to: '100' }] }, 'amount', false)) === '-5000,-10000', amounts(await search({ amount: [{ from: '50', to: '100' }] }, 'amount', false)));
check('and the other way', amounts(await search({ amount: [{ from: '50', to: '100' }] }, 'amount', true)) === '-10000,-5000');
check('open ended', amounts(await search({ amount: [{ from: '150', to: null }], type: ['expense'] })) === '-20000');
check('several of one kind: any of them', (await search({ amount: [{ from: '50', to: '50' }, { from: '200', to: '200' }] })).total === 2);
check('of different kinds: all of them', (await search({ amount: [{ from: '50', to: '100' }], date: [{ from: '2026-01-01', to: '2026-01-31' }] })).total === 1);
check('category and subcategory', (await search({ category: [market] })).total === (await as(A, 'select 1 from public.transaction_list where category_id = $1', [market])).rows.length && amounts(await search({ category: [market], subcategory: [uuid(602)] })) === '-20000');
check('type, account and payment method', (await search({ type: ['income'] })).total === 1 && (await search({ account: [cash] })).total === everything.total && (await search({ method: ['cash'], type: ['expense'] })).total === (await search({ type: ['expense'] })).total && (await search({ method: ['credit_card'] })).total === 0);
check('time of day, to the minute', (await search({ time: [{ from: '23:30', to: '23:30' }], date: [{ from: null, to: '2026-01-31' }] })).total === 1 && (await search({ time: [{ from: '09:00', to: '10:00' }], date: [{ from: null, to: '2026-01-31' }] })).total === 0);
check('past midnight', (await search({ time: [{ from: '22:00', to: '06:00' }], date: [{ from: null, to: '2026-01-31' }] })).total === 1);
check('in the person’s time zone', (await search({ time: [{ from: '05:00', to: '05:00' }], date: [{ from: null, to: '2026-01-31' }] }, 'date', true, 50, 0, A, 'Asia/Kolkata')).total === 1);
const names = async (sort, down) => (await search({}, sort, down)).rows;
const inOrder = (list, down) => { const known = list.filter((each) => each !== null); const sorted = [...known].sort(); return JSON.stringify(known) === JSON.stringify(down ? sorted.reverse() : sorted) && list.slice(known.length).every((each) => each === null); };
const sorts = { date: 'occurred_on', time: 'created_at', description: 'description', category: 'category_name', subcategory: 'subcategory_name', account: 'primary_account_name', type: 'kind', method: 'method' };
for (const [sort, key] of Object.entries(sorts)) for (const down of [false, true]) {
  const list = (await names(sort, down)).map((each) => sort === 'time' ? each[key].slice(11, 19) : typeof each[key] === 'string' ? each[key].toLowerCase() : each[key]);
  check(`sorted by ${sort} ${down ? 'down' : 'up'}, empty ones last`, list.length === everything.total && inOrder(list, down), JSON.stringify(list));
}
const pages = [...(await search({}, 'amount', true, 2, 0)).rows, ...(await search({}, 'amount', true, 2, 2)).rows].map((each) => each.id);
check('pages follow on from each other', JSON.stringify(pages) === JSON.stringify((await search({}, 'amount', true, 4, 0)).rows.map((each) => each.id)) && new Set(pages).size === 4);
const report = async (filters, group, uid = A) => { const answer = await as(uid, 'select public.report_transactions($1, $2, $3) as x', [JSON.stringify(filters), group, 'UTC']); return answer.ok ? answer.rows[0].x : answer; };
const add = (rows, key) => rows.reduce((sum, each) => sum + Number(each[key]), 0);
for (const group of ['day', 'category', 'subcategory', 'account', 'type', 'method']) {
  const rows = await report({}, group);
  check(`chart by ${group}: every transaction once`, Array.isArray(rows) && add(rows, 'entry_count') === everything.total && add(rows, 'total_minor') === everything.rows.reduce((sum, each) => sum + Math.abs(Number(each.primary_amount_minor)), 0), rows.error);
}
const byCategory = await report({ type: ['expense'] }, 'category');
const ledger = await spent();
check('by category as in the other reports', byCategory.every((each) => each.kind === 'expense' && ledger[each.label] === Number(each.total_minor)) && byCategory.length === Object.keys(ledger).length, JSON.stringify(byCategory));
check('with the same filters as the table', add(await report({ amount: [{ from: '50', to: '100' }] }, 'day'), 'entry_count') === 2);
check('a chart is also only one’s own', add(await report({}, 'day', B), 'entry_count') === (await search({}, 'date', true, 50, 0, B)).total);
check('no other grouping', !(await report({}, 'user_id')).length);

// Phase 17: descriptions and sums.
await db.exec(`alter table public.transactions disable trigger user; update public.transactions set description = ' Milk ' where id = '${uuid(20)}'; update public.transactions set description = 'milk' where id = '${uuid(22)}'; alter table public.transactions enable trigger user`);
const milk = await search({ description: ['MILK'] });
check('by description, whole and in any case', milk.ok && milk.total === 2 && (await search({ description: ['mil'] })).total === 0, milk.error);
check('with other filters', (await search({ description: ['milk'], date: [{ from: '2026-01-01', to: '2026-01-31' }] })).total === 1);
const byDescription = await report({}, 'description');
check('chart by description: every transaction once', Array.isArray(byDescription) && add(byDescription, 'entry_count') === everything.total, byDescription.error);
check('one key whatever the case, a readable label', byDescription.filter((each) => each.key === 'milk').reduce((sum, each) => sum + each.entry_count, 0) === 2 && byDescription.every((each) => each.key === null || (each.label === each.label.trim() && each.label.toLowerCase() === each.key)));
const inside = await report({ category: [market], type: ['expense'] }, 'description');
const beside = await report({ category: [market], type: ['expense'] }, 'subcategory');
const split = (rows, key) => { const all = {}; for (const each of rows) all[each[key] ?? 'none'] = (all[each[key] ?? 'none'] ?? 0) + Number(each.total_minor); return JSON.stringify(Object.entries(all).sort()); };
check('split by subcategory as well, same totals', inside.length > 0 && split(inside, 'subcategory_id') === split(beside, 'key'), split(inside, 'subcategory_id'));
const whole = await search({}, 'date', true, 1, 0);
const addedUp = (await as(A, 'select public.search_transactions($1, $2, $3, $4, $5, $6) as x', ['{}', 'date', true, 'UTC', 1, 0])).rows[0].x.sums;
const wanted = {}; for (const each of everything.rows) if (['income', 'expense'].includes(each.kind)) wanted[each.kind] = (wanted[each.kind] ?? 0) + Math.abs(Number(each.primary_amount_minor));
check('sums of all of them, not only the page', whole.rows.length === 1 && addedUp.length > 0 && addedUp.every((each) => ['income', 'expense'].includes(each.kind)) && addedUp.reduce((all, each) => all + Number(each.total_minor), 0) === Object.values(wanted).reduce((a, b) => a + b, 0), JSON.stringify([addedUp, wanted]));
check('nothing found: no sums', JSON.stringify((await as(A, 'select public.search_transactions($1, $2, $3, $4, $5, $6) as x', ['{"description":["nope"]}', 'date', true, 'UTC', 1, 0])).rows[0].x.sums) === '[]');
check('descriptions are only one’s own', !(await report({}, 'description', B)).some((each) => each.key === 'milk'));
check('nothing but the known columns and filters', !(await search({}, 'date; drop table x')).ok && !(await search({ any: [] })).ok && !(await search({ category: 'x' })).ok);

await db.exec('set role anon');
check('nothing without signing in', await db.query('select * from public.subcategories').then(() => false, () => true) && await db.query('select public.delete_subcategory($1)', [uuid(401)]).then(() => false, () => true));
await db.exec('reset role');
await db.exec(`delete from auth.users where id = '${B}'`);
console.log(results.join('\n'));
process.exitCode = results.some((each) => each.startsWith('FAIL')) ? 1 : 0;
