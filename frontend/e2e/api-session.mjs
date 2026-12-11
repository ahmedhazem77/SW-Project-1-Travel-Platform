// ACC-06: idle session timeout (30 min). Idle time is simulated by backdating the session row in Mongo.
import { Client, check, j, summary } from './lib.mjs';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const ctx = JSON.parse(fs.readFileSync('/tmp/opencode/e2e/ctx.json'));
const mongo = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', 'sw_verify', '--eval', js]).toString();
const t = new Client(); await t.post('/auth/login', { email: ctx.userEmail, password: 'Final12345' });
check('ACC-06', 'active session works', (await t.get('/auth/me')).status === 200);
mongo(`db.sessions.updateMany({}, {$set:{lastActivityAt:new Date(Date.now()-31*60*1000)}})`);
let r = await t.get('/auth/me');
check('ACC-06', 'session idle > 30 min => 401', r.status === 401, j(r));
r = await t.post('/auth/login', { email: ctx.userEmail, password: 'Final12345' });
check('ACC-06', 'can log in again after timeout', r.status === 200, j(r));
summary();
