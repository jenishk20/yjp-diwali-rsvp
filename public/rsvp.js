const form = document.getElementById('rsvp-form');
const submit = form.querySelector('button[type="submit"]');
const status = form.querySelector('.form-status');
const done = document.getElementById('done');
const FIELDS = ['name', 'email', 'dietary'];
const DIETARY_LABELS = { jain: 'Jain', vegetarian: 'vegetarian', vegan: 'vegan' };

function showErrors(errors = {}) {
  for (const field of FIELDS) {
    const message = errors[field] || '';
    document.getElementById(`${field}-error`).textContent = message;
    for (const input of form.querySelectorAll(`[name="${field}"]`)) {
      input.setAttribute('aria-invalid', message ? 'true' : 'false');
    }
  }
  const first = FIELDS.find((f) => errors[f]);
  if (first) form.querySelector(`[name="${first}"]`).focus();
}

// Same rules the server applies; the server stays the source of truth.
function check(data) {
  const errors = {};
  if (!data.name.trim()) errors.name = 'Please enter your name.';
  if (!data.email.trim()) errors.email = 'Please enter your email.';
  else if (!form.querySelector('#email').validity.valid) errors.email = 'Please enter a valid email address.';
  if (!data.dietary) errors.dietary = 'Please choose Jain, vegetarian, or vegan.';
  return errors;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = { name: '', email: '', dietary: '', ...Object.fromEntries(new FormData(form)) };
  const errors = check(data);
  showErrors(errors);
  if (Object.keys(errors).length) return;

  submit.disabled = true;
  status.textContent = 'Sending…';
  try {
    const res = await fetch('/api/rsvp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      showDone(data, body.updated);
      return;
    }
    showErrors(body.fields);
    status.textContent = body.error || 'Something went wrong. Please try again.';
  } catch {
    status.textContent = "We couldn't reach the server. Check your connection and try again.";
  } finally {
    submit.disabled = false;
  }
});

function showDone(data, updated) {
  const first = data.name.trim().split(/\s+/)[0];
  document.getElementById('done-title').textContent = updated ? 'Your RSVP is updated' : "You're on the list";
  document.getElementById('done-text').textContent =
    `Thanks, ${first}. We've noted ${DIETARY_LABELS[data.dietary]} for you. See you in Chicago on November 6!`;
  form.hidden = true;
  status.textContent = '';
  done.hidden = false;
  done.focus();
}

document.getElementById('again').addEventListener('click', () => {
  form.reset();
  showErrors();
  done.hidden = true;
  form.hidden = false;
  form.querySelector('#name').focus();
});
