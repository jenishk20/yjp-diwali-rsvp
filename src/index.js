// Cloudflare Worker: serves the static pages in /public and a small JSON API.
//
//   POST /api/rsvp        public    create or update an RSVP (one row per email)
//   POST /api/login       public    organizer password -> signed session cookie
//   POST /api/logout      public    clears the cookie
//   GET  /api/rsvps       organizer RSVPs + dietary counts as JSON
//   GET  /api/rsvps.csv   organizer CSV download, sorted by name for door check-in

import {
  DIETARY,
  SESSION_TTL_MS,
  chicagoTime,
  createSession,
  passwordMatches,
  readCookie,
  toCsv,
  validateRsvp,
  verifySession,
} from './lib.js';

const COOKIE = 'organizer_session';
const MAX_BODY_BYTES = 4096;

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      switch (`${request.method} ${url.pathname}`) {
        case 'POST /api/rsvp':
          return await submitRsvp(request, env);
        case 'POST /api/login':
          return await login(request, env, url);
        case 'POST /api/logout':
          return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', url, 0) });
        case 'GET /api/rsvps':
          return await listRsvps(request, env);
        case 'GET /api/rsvps.csv':
          return await downloadCsv(request, env, url);
      }
      if (url.pathname.startsWith('/api/')) return json({ error: 'Not found.' }, 404);
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);
      return json({ error: 'Something went wrong on our side. Please try again.' }, 500);
    }
  },
};

async function submitRsvp(request, env) {
  const body = await readJson(request);
  if (!body) return json({ error: 'Invalid request.' }, 400);

  // Honeypot: people never see the "website" field, simple bots fill it in.
  // Answer as if it worked so the bot has nothing to learn from.
  if (body.website) return json({ ok: true, updated: false });

  const result = validateRsvp(body);
  if (!result.ok) return json({ error: 'Please check the highlighted fields.', fields: result.errors }, 422);

  const { name, email, dietary } = result.value;
  // Same email again = the guest changing their answer, not a second guest,
  // so headcounts for the caterer stay right.
  const row = await env.DB.prepare(
    `INSERT INTO rsvps (name, email, dietary) VALUES (?1, ?2, ?3)
     ON CONFLICT (email) DO UPDATE SET
       name = excluded.name,
       dietary = excluded.dietary,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     RETURNING created_at != updated_at AS updated`,
  )
    .bind(name, email, dietary)
    .first();

  return json({ ok: true, updated: Boolean(row.updated) });
}

async function login(request, env, url) {
  const secret = env.ORGANIZER_PASSWORD;
  if (!secret) return json({ error: 'The organizer password has not been set up yet.' }, 503);

  const body = await readJson(request);
  if (!body || !(await passwordMatches(body.password, secret))) {
    await new Promise((resolve) => setTimeout(resolve, 750)); // makes guessing slow
    return json({ error: 'That password is not right.' }, 401);
  }

  const token = await createSession(secret);
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token, url, SESSION_TTL_MS / 1000) });
}

async function listRsvps(request, env) {
  if (!(await isOrganizer(request, env))) return json({ error: 'Please sign in.' }, 401);

  const rsvps = await allRsvps(env, 'created_at DESC');
  const counts = { total: rsvps.length, jain: 0, vegetarian: 0, vegan: 0 };
  for (const r of rsvps) counts[r.dietary] += 1;
  return json({ rsvps, counts });
}

async function downloadCsv(request, env, url) {
  if (!(await isOrganizer(request, env))) {
    return Response.redirect(new URL('/organizer', url).toString(), 303);
  }

  const rsvps = await allRsvps(env, 'name COLLATE NOCASE, email');
  const rows = [
    ['Name', 'Email', 'Dietary needs', 'RSVP time (Chicago)', 'Last updated (Chicago)'],
    ...rsvps.map((r) => [r.name, r.email, DIETARY[r.dietary], chicagoTime(r.created_at), chicagoTime(r.updated_at)]),
  ];
  const today = chicagoTime(new Date().toISOString()).slice(0, 10);

  // The BOM makes Excel read the file as UTF-8, so names like "Zoë" or "आशा" survive.
  return new Response('﻿' + toCsv(rows), {
    headers: {
      ...BASE_HEADERS,
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="yjp-diwali-mixer-rsvps-${today}.csv"`,
    },
  });
}

// --- helpers -----------------------------------------------------------------

async function allRsvps(env, orderBy) {
  const { results } = await env.DB.prepare(
    `SELECT name, email, dietary, created_at, updated_at FROM rsvps ORDER BY ${orderBy}`,
  ).all();
  return results;
}

function isOrganizer(request, env) {
  return verifySession(env.ORGANIZER_PASSWORD, readCookie(request.headers.get('Cookie'), COOKIE));
}

function sessionCookie(value, url, maxAgeSeconds) {
  // HttpOnly: page scripts can't read it. SameSite=Strict: other sites can't
  // send it, which also covers CSRF. Path=/api: only the API ever sees it.
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secure}`;
}

/** Parses a small JSON body. Requiring the JSON content type also blocks plain cross-site form posts. */
async function readJson(request) {
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) return null;
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;
  try {
    const data = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}
