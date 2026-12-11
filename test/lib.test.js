import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chicagoTime,
  createSession,
  csvCell,
  passwordMatches,
  readCookie,
  toCsv,
  validateRsvp,
  verifySession,
} from '../src/lib.js';

test('validateRsvp trims and normalizes a good RSVP', () => {
  assert.deepEqual(validateRsvp({ name: '  Asha   Shah ', email: ' Asha@Example.COM ', dietary: 'Jain' }), {
    ok: true,
    value: { name: 'Asha Shah', email: 'asha@example.com', dietary: 'jain' },
  });
});

test('validateRsvp reports every bad field', () => {
  const result = validateRsvp({ name: '   ', email: 'not-an-email', dietary: 'pescatarian' });
  assert.equal(result.ok, false);
  assert.deepEqual(Object.keys(result.errors).sort(), ['dietary', 'email', 'name']);
});

test('validateRsvp rejects non-string values and over-long names', () => {
  assert.equal(validateRsvp({ name: ['x'], email: {}, dietary: 1 }).ok, false);
  assert.equal(validateRsvp(null).ok, false);
  assert.ok(validateRsvp({ name: 'a'.repeat(101), email: 'a@b.co', dietary: 'vegan' }).errors.name);
});

test('validateRsvp strips control characters from names', () => {
  assert.equal(validateRsvp({ name: 'Ravi\u0000\nPatel', email: 'r@p.co', dietary: 'vegan' }).value.name, 'Ravi Patel');
});

test('csvCell quotes commas, quotes and newlines', () => {
  assert.equal(csvCell('Shah, Asha'), '"Shah, Asha"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('two\nlines'), '"two\nlines"');
  assert.equal(csvCell(null), '');
});

test('csvCell neutralizes spreadsheet formulas', () => {
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  assert.equal(csvCell('+1 312 555 0100'), "'+1 312 555 0100");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('-2'), "'-2");
});

test('toCsv joins rows with CRLF', () => {
  assert.equal(toCsv([['a', 'b'], ['c', 'd']]), 'a,b\r\nc,d\r\n');
});

test('chicagoTime converts UTC to Chicago time, DST included', () => {
  assert.equal(chicagoTime('2026-11-06T23:30:00.000Z'), '2026-11-06 17:30'); // CST, UTC-6
  assert.equal(chicagoTime('2026-10-20T15:05:00.000Z'), '2026-10-20 10:05'); // CDT, UTC-5
});

test('sessions verify, expire, and reject tampering', async () => {
  const token = await createSession('s3cret', 1_000, 500);
  assert.equal(await verifySession('s3cret', token, 1_200), true);
  assert.equal(await verifySession('s3cret', token, 1_500), false, 'expired');
  assert.equal(await verifySession('other', token, 1_200), false, 'wrong secret');

  const [exp, sig] = token.split('.');
  assert.equal(await verifySession('s3cret', `${Number(exp) + 60_000}.${sig}`, 1_200), false, 'extended expiry');
  for (const bad of ['', 'garbage', `${exp}.`, `${exp}.${sig}.x`, `abc.${sig}`, null, undefined]) {
    assert.equal(await verifySession('s3cret', bad, 1_200), false, `rejects ${bad}`);
  }
  assert.equal(await verifySession('', token, 1_200), false, 'no secret configured');
});

test('passwordMatches only accepts the exact password', async () => {
  assert.equal(await passwordMatches('correct horse', 'correct horse'), true);
  assert.equal(await passwordMatches('correct hors', 'correct horse'), false);
  assert.equal(await passwordMatches('', 'correct horse'), false);
  assert.equal(await passwordMatches(undefined, 'correct horse'), false);
  assert.equal(await passwordMatches('anything', undefined), false);
});

test('readCookie finds a cookie among others', () => {
  assert.equal(readCookie('a=1; organizer_session=abc.def; b=2', 'organizer_session'), 'abc.def');
  assert.equal(readCookie('xorganizer_session=nope', 'organizer_session'), null);
  assert.equal(readCookie(null, 'organizer_session'), null);
});
