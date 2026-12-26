// Local stand-in for the parts of Supabase FinTrack calls (PostgREST tables/RPC, a little Auth and
// Storage), backed by PGlite with FinTrack's real migrations, RLS and functions. For UI testing only.
// usage: node localsupabase.mjs <migrations dir> <port>
// Offline testing: GET http://127.0.0.1:<port-1>/offline makes the server drop every request; /online restores it.
import { PGlite } from '@electric-sql/pglite';
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const [dir, portArg] = process.argv.slice(2);
const port = Number(portArg ?? 54399);
const USER = '11111111-1111-4111-8111-111111111111';
const db = new PGlite();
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
for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(join(dir, file), 'utf8'));
await db.exec(`insert into auth.users (id, raw_user_meta_data) values ('${USER}', '{"full_name":"Asha Rao"}')`);
console.log('migrations applied; test user', USER);

const files = new Map();
const IDENT = /^[a-z_][a-z0-9_]*$/;
const q = (name) => {
  if (!IDENT.test(name)) throw Object.assign(new Error(`bad identifier ${name}`), { code: 'PGRST100' });
  return `"${name}"`;
};

function parseFilter(column, expr, values) {
  const dot = expr.indexOf('.');
  const op = expr.slice(0, dot);
  const raw = expr.slice(dot + 1);
  const ops = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' };
  if (op === 'is') return `${q(column)} is ${raw === 'null' ? 'null' : raw === 'true' ? 'true' : 'false'}`;
  if (op === 'in') {
    const items = raw.replace(/^\(|\)$/g, '').split(',').map((v) => v.replace(/^"|"$/g, ''));
    return `${q(column)} in (${items.map((v) => (values.push(v), `$${values.length}`)).join(', ')})`;
  }
  if (!ops[op]) throw Object.assign(new Error(`unsupported operator ${op}`), { code: 'PGRST100' });
  values.push(op.endsWith('like') ? raw.replace(/\*/g, '%') : raw);
  return `${q(column)} ${ops[op]} $${values.length}`;
}

function buildWhere(params, values) {
  const parts = [];
  for (const [key, value] of params) {
    if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue;
    if (key === 'or') {
      const inner = value.replace(/^\(|\)$/g, '').split(',').map((cond) => {
        const [col, ...rest] = cond.split('.');
        return parseFilter(col, rest.join('.'), values);
      });
      parts.push(`(${inner.join(' or ')})`);
    } else parts.push(parseFilter(key, value, values));
  }
  return parts.length ? ` where ${parts.join(' and ')}` : '';
}

function selectList(params) {
  const select = params.get('select');
  if (!select || select === '*') return '*';
  return select.split(',').map((c) => q(c.trim())).join(', ');
}

async function asUser(uid, fn) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return fn(tx);
  });
}

async function handleRest(req, url, body, uid) {
  const [, , , rel, fn] = url.pathname.split('/'); // /rest/v1/<rel>[/<fn>]
  const params = url.searchParams;
  const values = [];
  if (rel === 'rpc') {
    const args = body ? JSON.parse(body) : {};
    const meta = (await db.query(`select p.proretset, t.typtype from pg_proc p join pg_type t on t.oid = p.prorettype join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`, [fn])).rows[0];
    if (!meta) return [404, { code: 'PGRST202', message: `Could not find the function public.${fn}` }];
    const named = Object.entries(args).map(([k, v]) => (values.push(v === null ? null : Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string') ? `{${v.map((x) => JSON.stringify(x)).join(',')}}` : typeof v === 'object' ? JSON.stringify(v) : String(v)), `${q(k)} => $${values.length}`)).join(', ');
    const call = `public.${q(fn)}(${named})`;
    const sql = meta.proretset ? `select coalesce(json_agg(r), '[]') as body from ${call} r` : meta.typtype === 'c' ? `select to_json(r) as body from ${call} r` : `select to_json(${call}) as body`;
    const rows = await asUser(uid, (tx) => tx.query(sql, values));
    return [200, rows.rows[0].body];
  }
  const accept = req.headers['accept'] ?? '';
  const wantsObject = accept.includes('vnd.pgrst.object');
  const returning = (req.headers['prefer'] ?? '').includes('return=representation');
  let sql;
  if (req.method === 'GET') {
    const order = params.get('order');
    const orderSql = order
      ? ' order by ' + order.split(',').map((part) => {
          const [col, dirn, nulls] = part.split('.');
          return `${q(col)} ${dirn === 'desc' ? 'desc' : 'asc'}${nulls === 'nullsfirst' ? ' nulls first' : nulls === 'nullslast' ? ' nulls last' : ''}`;
        }).join(', ')
      : '';
    const limit = params.get('limit') ? ` limit ${Number(params.get('limit'))}` : '';
    const offset = params.get('offset') ? ` offset ${Number(params.get('offset'))}` : '';
    sql = `select ${selectList(params)} from public.${q(rel)}${buildWhere(params, values)}${orderSql}${limit}${offset}`;
  } else if (req.method === 'PATCH') {
    const patch = JSON.parse(body);
    const sets = Object.entries(patch).map(([k, v]) => (values.push(v === null ? null : String(v)), `${q(k)} = $${values.length}`)).join(', ');
    sql = `update public.${q(rel)} set ${sets}${buildWhere(params, values)} returning ${selectList(params)}`;
  } else if (req.method === 'POST') {
    const rowsIn = [].concat(JSON.parse(body));
    const cols = Object.keys(rowsIn[0]);
    const tuples = rowsIn.map((r) => `(${cols.map((c) => (values.push(r[c] === null ? null : String(r[c])), `$${values.length}`)).join(', ')})`).join(', ');
    sql = `insert into public.${q(rel)} (${cols.map(q).join(', ')}) values ${tuples} returning ${selectList(params)}`;
  } else if (req.method === 'DELETE') {
    sql = `delete from public.${q(rel)}${buildWhere(params, values)} returning ${selectList(params)}`;
  } else return [405, { message: 'method' }];
  const wrapped = req.method === 'GET' ? `select coalesce(json_agg(t), '[]') as body from (${sql}) t` : `with t as (${sql}) select coalesce(json_agg(t), '[]') as body from t`;
  const result = await asUser(uid, (tx) => tx.query(wrapped, values));
  const rows = result.rows[0].body;
  if (req.method !== 'GET' && !returning) return [204, null];
  if (wantsObject) {
    if (rows.length !== 1) return [406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows` }];
    return [200, rows[0]];
  }
  return [200, rows];
}

function userFromAuth(req) {
  const token = (req.headers['authorization'] ?? '').replace(/^Bearer /, '');
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString());
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

let SIMULATED_OFFLINE = false;
createServer((req, res) => { SIMULATED_OFFLINE = req.url.includes("/offline"); res.end(String(SIMULATED_OFFLINE)); }).listen(port - 1, "127.0.0.1");
createServer(async (req, res) => {
  if (SIMULATED_OFFLINE) return req.socket.destroy();
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] ?? '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,PUT,OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'content-range');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const uid = userFromAuth(req);
  const send = (status, value, type = 'application/json') => {
    res.writeHead(status, { 'content-type': type });
    res.end(value === null ? '' : Buffer.isBuffer(value) ? value : JSON.stringify(value));
  };
  try {
    if (url.pathname.startsWith('/rest/v1/')) {
      const [status, value] = await handleRest(req, url, raw.toString(), uid);
      console.log(req.method, url.pathname + url.search, status);
      return send(status, value);
    }
    if (url.pathname === '/auth/v1/user') return send(200, { id: USER, email: 'asha@example.test', aud: 'authenticated', role: 'authenticated', created_at: '2026-12-01T09:00:00Z', app_metadata: {}, user_metadata: {} });
    if (url.pathname === '/auth/v1/logout') return send(204, null);
    const sign = url.pathname.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
    if (sign && req.method === 'POST') return send(200, { signedURL: `/object/sign/${sign[1]}/${sign[2]}?token=local` });
    if (sign && req.method === 'GET') {
      const file = files.get(`${sign[1]}/${decodeURIComponent(sign[2])}`);
      return file ? send(200, file.data, file.type) : send(404, { message: 'not found' });
    }
    const listing = url.pathname.match(/^\/storage\/v1\/object\/list\/([^/]+)$/);
    if (listing && req.method === 'POST') {
      const folder = `${listing[1]}/${uid}/`;
      if (JSON.parse(raw.toString()).prefix.replace(/\/$/, '') !== uid) return send(200, []);
      return send(200, [...files.keys()].filter((key) => key.startsWith(folder)).map((key) => ({ name: key.slice(folder.length), id: key })));
    }
    const obj = url.pathname.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
    if (obj && (req.method === 'POST' || req.method === 'PUT')) {
      const path = decodeURIComponent(obj[2]);
      if (path.split('/')[0] !== uid) return send(403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      files.set(`${obj[1]}/${path}`, { data: raw, type: req.headers['content-type'] ?? 'application/octet-stream' });
      return send(200, { Key: `${obj[1]}/${path}`, Id: path });
    }
    const bucket = url.pathname.match(/^\/storage\/v1\/object\/([^/]+)$/);
    if (bucket && req.method === 'DELETE') {
      for (const prefix of JSON.parse(raw.toString()).prefixes ?? []) files.delete(`${bucket[1]}/${prefix}`);
      return send(200, []);
    }
    send(404, { message: `no route ${req.method} ${url.pathname}` });
  } catch (error) {
    console.log('ERR', req.method, url.pathname + url.search, error.code, error.message);
    send(400, { code: error.code ?? 'XX000', message: error.message, details: null, hint: null });
  }
}).listen(port, '127.0.0.1', () => console.log(`local supabase on http://127.0.0.1:${port}`));
