// Shared helpers for the e2e scripts. Backend env is read from ../../backend/.env.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const BASE = process.env.API_URL ?? 'http://localhost:3000/api';
export const WEB = process.env.WEB_URL ?? 'http://localhost:3100';
const here = path.dirname(fileURLToPath(import.meta.url));

export function backendEnv() {
  const out = {};
  for (const l of readFileSync(path.join(here, '../../backend/.env'), 'utf8').split('\n')) {
    const m = l.match(/^([A-Z_]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

export class Client {
  constructor(base = BASE) { this.base = base; this.jar = new Map(); }
  async req(method, url, body, { raw, headers: extra } = {}) {
    const headers = { ...extra };
    if (body !== undefined && !(body instanceof FormData)) headers['content-type'] = 'application/json';
    if (this.jar.size) headers.cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(this.base + url, {
      method, headers,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      redirect: 'manual',
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(';'); const i = kv.indexOf('=');
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (!v || /expires=Thu, 01 Jan 1970/i.test(c) || /max-age=0/i.test(c)) this.jar.delete(k); else this.jar.set(k, v);
    }
    if (raw) return res;
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, ok: res.ok, data, headers: res.headers };
  }
  get(u) { return this.req('GET', u); }
  post(u, b = {}, o) { return this.req('POST', u, b, o); }
  patch(u, b = {}) { return this.req('PATCH', u, b); }
  put(u, b = {}) { return this.req('PUT', u, b); }
  del(u, b) { return this.req('DELETE', u, b); }
}

export const results = [];
export function check(id, desc, ok, extra = '') {
  results.push({ id, desc, ok: !!ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${desc}${ok ? '' : ' :: ' + extra}`);
  return !!ok;
}
export const j = (x) => JSON.stringify(x)?.slice(0, 300);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function summary() {
  const f = results.filter((r) => !r.ok);
  console.log(`\n${results.length - f.length}/${results.length} passed`);
  for (const r of f) console.log('  FAIL', r.id, r.desc, r.extra);
  return f.length;
}

export async function waitFor(fn, ms = 40000, step = 2000) {
  const end = Date.now() + ms; let v;
  while (Date.now() < end) { v = await fn(); if (v) return v; await sleep(step); }
  return v;
}
