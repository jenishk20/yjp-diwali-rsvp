// Pure helpers shared by the Worker and the unit tests. No I/O in here.

export const DIETARY = {
  jain: 'Jain',
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
};

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // one working evening

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

const asText = (value) => (typeof value === 'string' ? value : '');

/** Normalizes an RSVP and returns either { ok, value } or { ok: false, errors }. */
export function validateRsvp(input) {
  const name = asText(input?.name).replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  const email = asText(input?.email).trim().toLowerCase();
  const dietary = asText(input?.dietary).trim().toLowerCase();

  const errors = {};
  if (!name) errors.name = 'Please enter your name.';
  else if (name.length > 100) errors.name = 'Please keep your name under 100 characters.';

  if (!email) errors.email = 'Please enter your email.';
  else if (email.length > 254 || !EMAIL_RE.test(email)) errors.email = 'Please enter a valid email address.';

  if (!Object.hasOwn(DIETARY, dietary)) errors.dietary = 'Please choose Jain, vegetarian, or vegan.';

  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, value: { name, email, dietary } };
}

/** One CSV cell, quoted when needed and safe to open in Excel or Sheets. */
export function csvCell(value) {
  let text = value == null ? '' : String(value);
  // Spreadsheets run a cell that starts with one of these as a formula,
  // so a guest named "=HYPERLINK(...)" must not become a live link.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows) {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const chicagoParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "2026-11-06 17:30": the event is in Chicago, so organizers read Chicago time. */
export function chicagoTime(iso) {
  const p = Object.fromEntries(chicagoParts.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// --- Organizer sessions ------------------------------------------------------
// A session is "<expiry ms>.<HMAC-SHA256 of the expiry>", signed with a server
// secret. Nothing is stored server-side; changing the secret signs everyone out.

const enc = new TextEncoder();

const hmacKey = (secret) =>
  crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

const toB64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const fromB64url = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export async function createSession(secret, now = Date.now(), ttlMs = SESSION_TTL_MS) {
  const exp = String(now + ttlMs);
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(`organizer.${exp}`));
  return `${exp}.${toB64url(sig)}`;
}

export async function verifySession(secret, token, now = Date.now()) {
  if (!secret || typeof token !== 'string') return false;
  const [exp, sig, extra] = token.split('.');
  if (extra !== undefined || !/^\d{1,16}$/.test(exp ?? '') || !sig) return false;
  if (Number(exp) <= now) return false;
  try {
    // subtle.verify compares in constant time.
    return await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(sig), enc.encode(`organizer.${exp}`));
  } catch {
    return false;
  }
}

/** Constant-time password check: compares fixed-length digests, never the raw strings. */
export async function passwordMatches(input, expected) {
  if (typeof input !== 'string' || !input || !expected) return false;
  const [a, b] = await Promise.all(
    [input, expected].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))),
  );
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function readCookie(header, name) {
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
