// Shared helpers for the e2e scripts. Backend env is read from ../../backend/.env.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const BASE = process.env.API_URL ?? 'http://localhost:4000/api';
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

// ---- Test inbox (Mailpit). Run the backend with SMTP_HOST/SMTP_PORT pointing at it.
export const MAIL_API = process.env.MAIL_API ?? 'http://localhost:8025';

/** Waits for the newest mail to `to` whose subject matches, returns its text. */
export async function mailTo(to, subject, ms = 15000) {
  const hit = await waitFor(async () => {
    const list = await (await fetch(`${MAIL_API}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    const m = list.messages?.find((x) => subject.test(x.Subject));
    return m ? (await (await fetch(`${MAIL_API}/api/v1/message/${m.ID}`)).json()).Text : null;
  }, ms, 500);
  return hit ?? null;
}

export const linkToken = (text) => text?.match(/token=([a-f0-9]+)/)?.[1];

/** ACC-02: confirms a freshly registered account so it may book. */
export async function verifyEmail(email, base = BASE) {
  const token = linkToken(await mailTo(email, /verify/i));
  if (!token) throw new Error(`no verification mail for ${email}`);
  const res = await fetch(`${base}/auth/verify-email?token=${token}`);
  if (!res.ok) throw new Error(`verify-email failed ${res.status}`);
}
