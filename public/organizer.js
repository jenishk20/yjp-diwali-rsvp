const $ = (id) => document.getElementById(id);
const LABELS = { jain: 'Jain', vegetarian: 'Vegetarian', vegan: 'Vegan' };
const when = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const clock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });

let rsvps = [];

function show(view) {
  $('loading').hidden = true;
  $('signin').hidden = view !== 'signin';
  $('dashboard').hidden = view !== 'dashboard';
  $('org-actions').hidden = view !== 'dashboard';
}

async function load() {
  try {
    const res = await fetch('/api/rsvps', { cache: 'no-store' });
    if (res.status === 401) {
      show('signin');
      $('password').focus();
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    rsvps = data.rsvps;
    for (const key of ['total', 'jain', 'vegetarian', 'vegan']) $(`count-${key}`).textContent = data.counts[key];
    render();
    $('updated-at').textContent = `Updated ${clock.format(new Date())} Chicago time`;
    show('dashboard');
  } catch {
    $('loading').hidden = false;
    $('loading').textContent = "Couldn't load RSVPs. Refresh the page to try again.";
  }
}

function cell(text) {
  const td = document.createElement('td');
  td.textContent = text; // guest input is only ever set as text, never as HTML
  return td;
}

function render() {
  const query = $('filter').value.trim().toLowerCase();
  const shown = query
    ? rsvps.filter((r) => r.name.toLowerCase().includes(query) || r.email.includes(query))
    : rsvps;

  $('rows').replaceChildren(
    ...shown.map((r) => {
      const tr = document.createElement('tr');
      const diet = document.createElement('td');
      const pill = document.createElement('span');
      pill.className = `pill pill-${LABELS[r.dietary] ? r.dietary : 'other'}`;
      pill.textContent = LABELS[r.dietary] || r.dietary;
      diet.append(pill);
      tr.append(cell(r.name), cell(r.email), diet, cell(when.format(new Date(r.created_at))));
      return tr;
    }),
  );

  $('empty').hidden = shown.length > 0;
  $('empty').textContent = rsvps.length
    ? 'No guests match that search.'
    : 'No RSVPs yet. Share the RSVP page to get the first one.';
}

$('signin-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const status = $('signin-status');
  const password = $('password').value;
  if (!password) {
    status.textContent = 'Please enter the organizer password.';
    return;
  }
  const button = event.target.querySelector('button');
  button.disabled = true;
  status.textContent = 'Signing in…';
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      status.textContent = body.error || 'Sign-in failed. Please try again.';
      $('password').select();
      return;
    }
    $('password').value = '';
    status.textContent = '';
    await load();
  } catch {
    status.textContent = "We couldn't reach the server. Please try again.";
  } finally {
    button.disabled = false;
  }
});

$('signout').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' }).catch(() => {});
  rsvps = [];
  $('rows').replaceChildren();
  show('signin');
  $('password').focus();
});

$('refresh').addEventListener('click', load);
$('filter').addEventListener('input', render);

load();
