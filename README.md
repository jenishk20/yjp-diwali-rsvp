# YJP Diwali Mixer RSVP

A small RSVP site for a fictional event, the **YJP Diwali Mixer, Chicago, November 6**.

- **Guests** fill in name, email, and dietary needs (Jain, vegetarian, or vegan).
- **Organizers** sign in with a password at `/organizer` to see every RSVP and a count per diet.
- **CSV download** of the guest list from the organizer view.

**Live:** https://yjp-diwali-rsvp.jkothari2001.workers.dev

It runs on Cloudflare's free tier: one Worker serves the pages and a small JSON API, and a D1 (SQLite) database stores the RSVPs.

## Choices

| Decision | Why |
| --- | --- |
| Cloudflare Workers + D1, no framework | Free, always on (no cold-start sleep like other free hosts), and a real database, so RSVPs survive deploys. The whole backend is under 300 lines of plain JavaScript, comments included. |
| One RSVP per email | Submitting again with the same email **updates** the guest's answer instead of adding a second row, so the caterer's counts stay right. The form says so. |
| Counts per diet at the top of the organizer view | Usually the first thing an organizer needs to tell the caterer. |
| CSV sorted by name, times in Chicago time | Ready to print for door check-in. It has a UTF-8 BOM so Excel keeps names like "Zoë" intact. |
| Password sign-in with a signed, HttpOnly cookie | The brief allowed a password. One shared secret is right for a few organizers, and nothing else to set up. |
| Styled after YJP's website | Same electric royal blue, navy and periwinkle tints, Roboto, pill buttons, and blue-highlighted headings as yjp.jaina.org, with a gold diya for Diwali. It does not use the YJP logo, and the footer says it is not an official YJP page. |

## Security

- Guest data is only returned by `/api/rsvps` and `/api/rsvps.csv`, and both check the session on the server. The organizer page itself holds no data.
- Sessions are `expiry.HMAC-SHA256(expiry)`, signed with the organizer password, and last 8 hours. The cookie is `HttpOnly`, `Secure`, `SameSite=Strict` and scoped to `/api`. Changing the password signs everyone out.
- The password check compares SHA-256 digests in constant time, and a wrong password waits 750 ms before answering.
- POST endpoints only accept `application/json`, which, with `SameSite=Strict`, blocks cross-site form posts (CSRF).
- Guest input is validated on the server (lengths, email format, diet must be one of three values) and in the database (`CHECK` constraints). The organizer table renders it with `textContent` only, never as HTML.
- CSV cells that start with `=`, `+`, `-` or `@` get a leading `'`, so a malicious name can't run as a spreadsheet formula.
- A strict Content-Security-Policy (`default-src 'self'`, no inline scripts) and a honeypot field against basic spam bots.

Known limits, fine for a demo but worth noting: anyone who knows a guest's email could change that guest's RSVP; signing out clears the cookie but a copied token stays valid until it expires; there's no per-IP rate limit beyond the login delay.

## Run it locally

Requires Node 20+.

```bash
npm install
cp .dev.vars.example .dev.vars          # then set ORGANIZER_PASSWORD
npm run db:migrate:local
npm run dev                             # http://localhost:8787
```

## Tests

```bash
npm test          # unit tests: validation, CSV escaping, sessions, password check
npm run smoke     # end-to-end against `npm run dev`: form, update-by-email, auth, CSV
```

## Deploy

```bash
npx wrangler login
npx wrangler deploy                      # creates the D1 database on first deploy
npm run db:migrate:remote
npx wrangler secret put ORGANIZER_PASSWORD
```

The live demo is seeded with seven sample guests (all `@example.com`) so the organizer view has something in it: `npx wrangler d1 execute DB --remote --file seed/demo.sql`.

## Layout

```
src/index.js        Worker: routes, auth, database queries, CSV
src/lib.js          Pure helpers: validation, CSV, sessions (unit tested)
migrations/         D1 schema
seed/demo.sql       Sample guests for the demo
public/             RSVP page, organizer page, CSS, security headers
test/, scripts/     Unit tests and the end-to-end smoke test
```
