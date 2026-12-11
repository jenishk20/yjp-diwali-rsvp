// End-to-end check against a running Worker (default: `npm run dev` on :8787).
//   npm run smoke
// It writes test RSVPs, so it refuses to run against anything but localhost.

import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787';
const host = new URL(BASE).hostname;
if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
  console.error(`Refusing to write test RSVPs to ${BASE}. Point BASE_URL at a local dev server.`);
  process.exit(1);
}

const password =
  process.env.ORGANIZER_PASSWORD ||
  readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^ORGANIZER_PASSWORD=(.*)$/m)?.[1];
assert.ok(password, 'Set ORGANIZER_PASSWORD or create .dev.vars');

const run = Date.now();
const email = `smoke+${run}@example.com`;
let passed = 0;

async function step(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const post = (path, body, headers = {}) =>
  fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    redirect: 'manual',
  });
const get = (path, headers = {}) => fetch(BASE + path, { headers, redirect: 'manual' });

console.log(`Smoke test against ${BASE}`);

await step('RSVP page and organizer page are served', async () => {
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /YJP Diwali Mixer/);
  assert.match(home.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.equal((await get('/organizer')).status, 200);
});

await step('organizer data is locked without a session', async () => {
  assert.equal((await get('/api/rsvps')).status, 401);
  const csv = await get('/api/rsvps.csv');
  assert.equal(csv.status, 303);
  assert.match(csv.headers.get('location'), /\/organizer$/);
  assert.equal((await get('/api/rsvps', { Cookie: 'organizer_session=99999999999999.forged' })).status, 401);
});

await step('invalid RSVPs are rejected with field errors', async () => {
  const res = await post('/api/rsvp', { name: '', email: 'nope', dietary: 'keto' });
  assert.equal(res.status, 422);
  assert.deepEqual(Object.keys((await res.json()).fields).sort(), ['dietary', 'email', 'name']);
  assert.equal((await post('/api/rsvp', 'name=x', { 'Content-Type': 'application/x-www-form-urlencoded' })).status, 400);
  assert.equal((await post('/api/rsvp', '{not json')).status, 400);
});

await step('a new RSVP is saved', async () => {
  const res = await post('/api/rsvp', { name: '=Smoke Test, Jr.', email, dietary: 'jain' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, updated: false });
});

await step('the same email updates instead of duplicating', async () => {
  const res = await post('/api/rsvp', { name: '=Smoke Test, Jr.', email: email.toUpperCase(), dietary: 'vegan' });
  assert.deepEqual(await res.json(), { ok: true, updated: true });
});

await step('honeypot submissions are dropped silently', async () => {
  const res = await post('/api/rsvp', { name: 'Bot', email: `bot+${run}@example.com`, dietary: 'vegan', website: 'spam.example' });
  assert.equal(res.status, 200);
});

await step('a wrong password is refused', async () => {
  const res = await post('/api/login', { password: `${password}x` });
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('set-cookie'), null);
});

let cookie;
await step('the right password returns an HttpOnly, SameSite=Strict session cookie', async () => {
  const res = await post('/api/login', { password });
  assert.equal(res.status, 200);
  const setCookie = res.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.match(setCookie, /Path=\/api/);
  cookie = setCookie.split(';')[0];
});

await step('organizer sees one row per guest, with counts', async () => {
  const res = await get('/api/rsvps', { Cookie: cookie });
  assert.equal(res.status, 200);
  const { rsvps, counts } = await res.json();
  const mine = rsvps.filter((r) => r.email === email);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].dietary, 'vegan');
  assert.equal(rsvps.some((r) => r.email === `bot+${run}@example.com`), false, 'honeypot row was stored');
  assert.equal(counts.total, rsvps.length);
  assert.equal(counts.jain + counts.vegetarian + counts.vegan, counts.total);
});

await step('CSV downloads as UTF-8 with a header row and safe cells', async () => {
  const res = await get('/api/rsvps.csv', { Cookie: cookie });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/csv/);
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="yjp-diwali-mixer-rsvps-\d{4}-\d{2}-\d{2}\.csv"$/);
  const body = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await res.arrayBuffer());
  assert.equal(body.charCodeAt(0), 0xfeff, 'starts with a BOM');
  const lines = body.slice(1).split('\r\n');
  assert.equal(lines[0], 'Name,Email,Dietary needs,RSVP time (Chicago),Last updated (Chicago)');
  assert.ok(lines.some((l) => l.startsWith(`"'=Smoke Test, Jr.",${email},Vegan,`)), 'formula neutralized and quoted');
});

await step('signing out clears the cookie', async () => {
  const res = await post('/api/logout', {}, { Cookie: cookie });
  assert.match(res.headers.get('set-cookie'), /Max-Age=0/);
});

await step('unknown API routes return 404', async () => {
  assert.equal((await get('/api/nope')).status, 404);
  assert.equal((await fetch(`${BASE}/api/rsvps`, { method: 'DELETE' })).status, 404);
});

console.log(`\n${passed} checks passed.`);
