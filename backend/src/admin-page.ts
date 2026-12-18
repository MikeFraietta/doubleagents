export function adminPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Double Agents admin</title>
  <style>
    :root { --ink:#0c0c0c; --paper:#fcf5e7; --mint:#9efabb; }
    * { box-sizing: border-box; }
    body { margin:0; font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; background:var(--ink); color:var(--paper); }
    main { max-width: 1100px; margin: 0 auto; padding: 1.5rem; }
    h1 { font-family: Impact, "Arial Narrow", sans-serif; text-transform: uppercase; transform: skew(-10deg); letter-spacing: -.02em; }
    .card { background: var(--paper); color: var(--ink); border-radius: 8px; padding: 1.2rem; margin: 1rem 0; }
    label { display:block; font-weight:700; margin: .6rem 0 .3rem; }
    input, select, button { font: inherit; }
    input, select { width: 100%; padding: .6rem; }
    button { background: var(--mint); color: var(--ink); border: 0; border-radius: 5px; padding: .65rem 1rem; font-weight: 700; cursor: pointer; margin: .3rem .3rem 0 0; }
    button.dark { background: var(--ink); color: var(--paper); }
    table { width: 100%; border-collapse: collapse; font-size: .95rem; }
    th, td { text-align: left; border-bottom: 1px solid #ccc; padding: .45rem .3rem; vertical-align: top; }
    .muted { color: #d8d4c9; }
    .err { color: #ffb4a8; font-weight: 700; }
    .ok { color: #9efabb; }
    .row { display:flex; gap: .6rem; flex-wrap: wrap; }
  </style>
</head>
<body>
<main>
  <h1>Roster admin</h1>
  <p class="muted">Test mode tools. Charges run only after you mark a team formed.</p>
  <div class="card">
    <label for="token">Admin token</label>
    <input id="token" type="password" autocomplete="off">
    <div class="row">
      <button type="button" id="load">Load events</button>
    </div>
    <p id="status"></p>
  </div>
  <div id="events"></div>
</main>
<script>
const tokenInput = document.getElementById('token');
const statusEl = document.getElementById('status');
const eventsEl = document.getElementById('events');
tokenInput.value = sessionStorage.getItem('da_admin_token') || '';

function headers() {
  return { 'Authorization': 'Bearer ' + tokenInput.value, 'content-type': 'application/json' };
}
function setStatus(text, ok) {
  statusEl.textContent = text;
  statusEl.className = ok ? 'ok' : 'err';
}
async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function money(cents) {
  return '$' + (Number(cents || 0) / 100).toFixed(2);
}
async function loadEvents() {
  sessionStorage.setItem('da_admin_token', tokenInput.value);
  setStatus('Loading...', true);
  try {
    const data = await api('/admin/api/events', { headers: headers() });
    eventsEl.innerHTML = data.events.map(renderEvent).join('');
    setStatus('Loaded ' + data.events.length + ' event(s).', true);
    data.events.forEach(event => bindEvent(event.id));
  } catch (err) {
    setStatus(err.message, false);
  }
}
function renderEvent(event) {
  const rows = (event.signups || []).map(s => \`
    <tr>
      <td>\${escapeHtml(s.player_first_name)}<br><small>\${escapeHtml(s.player_birth_date)}</small></td>
      <td>\${escapeHtml(s.parent_name)}<br><small>\${escapeHtml(s.parent_email)}</small></td>
      <td>\${escapeHtml(s.jersey_size)} / \${escapeHtml(s.experience_level)}</td>
      <td>\${escapeHtml(s.status)}</td>
      <td>\${s.amount_charged_cents ? money(s.amount_charged_cents) : ''}</td>
      <td>
        \${s.status === 'card_saved' || s.status === 'pending_card' ? '<button data-cancel=\"' + s.id + '\">Cancel family</button>' : ''}
        \${s.status === 'charged' ? '<button data-refund=\"' + s.id + '\">Refund minus $10</button>' : ''}
      </td>
    </tr>\`).join('');
  return \`
    <section class="card" data-event="\${event.id}">
      <h2>\${escapeHtml(event.name)}</h2>
      <p>\${escapeHtml(event.location)} · \${escapeHtml(event.starts_on)} · \${escapeHtml(event.age_group)}</p>
      <p><strong>Roster:</strong> \${event.roster_count} saved / \${event.roster_target} target. Status: \${escapeHtml(event.status)}</p>
      <p>Tournament fee: \${money(event.tournament_fee_cents)}. Annual pass: \${money(event.annual_pass_cents)}.</p>
      <div class="row">
        <button data-form="\${event.id}">Mark team formed and charge</button>
        <button class="dark" data-unform="\${event.id}">Team did not form</button>
      </div>
      <table>
        <thead><tr><th>Player</th><th>Parent</th><th>Kit / level</th><th>Status</th><th>Charged</th><th></th></tr></thead>
        <tbody>\${rows || '<tr><td colspan="6">No signups yet.</td></tr>'}</tbody>
      </table>
    </section>\`;
}
function bindEvent(eventId) {
  const root = document.querySelector('[data-event=\"' + eventId + '\"]');
  root.querySelector('[data-form]')?.addEventListener('click', async () => {
    if (!confirm('Mark this team formed and charge saved cards?')) return;
    try {
      const result = await api('/admin/api/events/' + eventId + '/form', { method: 'POST', headers: headers(), body: '{}' });
      setStatus('Formed. Charged ' + result.charged + ', payment links ' + result.needs_action + ', failed ' + result.failed + '.', true);
      loadEvents();
    } catch (err) { setStatus(err.message, false); }
  });
  root.querySelector('[data-unform]')?.addEventListener('click', async () => {
    if (!confirm('Mark that this team did not form? Families will not be charged.')) return;
    try {
      await api('/admin/api/events/' + eventId + '/did-not-form', { method: 'POST', headers: headers(), body: '{}' });
      setStatus('Event closed with no charges.', true);
      loadEvents();
    } catch (err) { setStatus(err.message, false); }
  });
  root.querySelectorAll('[data-cancel]').forEach(btn => btn.addEventListener('click', async () => {
    if (!confirm('Cancel this family before formation? No charge will be made.')) return;
    try {
      await api('/admin/api/signups/' + btn.dataset.cancel + '/cancel', { method: 'POST', headers: headers(), body: '{}' });
      setStatus('Family cancelled. No charge.', true);
      loadEvents();
    } catch (err) { setStatus(err.message, false); }
  }));
  root.querySelectorAll('[data-refund]').forEach(btn => btn.addEventListener('click', async () => {
    if (!confirm('Refund the tournament fee minus $10? Confirm the spot was refilled. The annual pass is not refunded.')) return;
    try {
      await api('/admin/api/signups/' + btn.dataset.refund + '/refund', { method: 'POST', headers: headers(), body: JSON.stringify({ spot_refilled: true }) });
      setStatus('Refund issued minus $10. Annual pass kept.', true);
      loadEvents();
    } catch (err) { setStatus(err.message, false); }
  }));
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
document.getElementById('load').addEventListener('click', loadEvents);
if (tokenInput.value) loadEvents();
</script>
</body>
</html>`;
}
