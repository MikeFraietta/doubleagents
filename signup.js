(() => {
  'use strict';
  const config = window.DA_SIGNUP || { live: false, apiBase: '', defaultEventId: '' };
  const live = !!config.live && !!config.apiBase;
  const form = document.querySelector('#signup-form');
  const eventSelect = document.querySelector('#event_id');
  const summary = document.querySelector('#event-summary');
  const preview = document.querySelector('#preview-note');
  const error = document.querySelector('#err');
  const send = form.querySelector('[type=submit]');
  const done = document.querySelector('#preview-done');
  let sending = false;

  preview.hidden = live;
  send.textContent = live ? 'Save card and sign up' : 'Preview signup';

  function money(cents) {
    return '$' + (Number(cents || 0) / 100).toFixed(0);
  }

  async function loadEvents() {
    const params = new URLSearchParams(location.search);
    const wanted = params.get('event') || config.defaultEventId;
    if (!live) {
      eventSelect.innerHTML = '<option value="emsc-10u-boys-indoor-2027-01-16">EMSC 10U boys indoor · Jan 16, 2027</option>';
      summary.textContent = 'EMSC 10U boys indoor soccer tournament on Long Island, January 16, 2027. About 10 players. Your card is saved at signup and charged only if the team forms.';
      return;
    }
    const response = await fetch(config.apiBase.replace(/\/+$/, '') + '/events');
    if (!response.ok) throw new Error('Could not load tournaments.');
    const data = await response.json();
    const events = data.events || [];
    if (!events.length) throw new Error('No tournament is open for signup.');
    eventSelect.innerHTML = events.map(event => {
      const selected = event.id === wanted ? ' selected' : '';
      return '<option value="' + event.id + '"' + selected + '>' + event.name + ' · ' + event.location + '</option>';
    }).join('');
    const current = events.find(event => event.id === eventSelect.value) || events[0];
    summary.textContent = current.name + ' in ' + current.location + ' on ' + current.starts_on +
      '. Tournament fee ' + money(current.tournament_fee_cents) +
      '. Annual pass ' + money(current.annual_pass_cents) +
      ' if the family does not already have one. Your card is saved at signup and charged only if the team forms.';
  }

  form.addEventListener('input', () => { error.textContent = ''; });
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (sending) return;
    error.textContent = '';
    const data = new FormData(form);
    if (data.get('organization-url')) return;
    if (!data.get('experience_level')) {
      error.textContent = 'Choose an experience level.';
      return;
    }
    if (!data.get('accepted_guarantee') || !data.get('accepted_refund_policy')) {
      error.textContent = 'Please accept the no-risk guarantee and refund policy.';
      return;
    }
    if (!form.reportValidity()) return;

    if (!live) {
      document.querySelector('#preview-player').textContent = data.get('player_first_name');
      document.querySelector('#preview-event').textContent = eventSelect.options[eventSelect.selectedIndex].text;
      form.hidden = true;
      done.hidden = false;
      done.focus();
      return;
    }

    sending = true;
    send.disabled = true;
    send.textContent = 'Saving…';
    try {
      const response = await fetch(config.apiBase.replace(/\/+$/, '') + '/signups', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          event_id: data.get('event_id'),
          parent_name: data.get('parent_name'),
          parent_email: data.get('parent_email'),
          parent_phone: data.get('parent_phone'),
          player_first_name: data.get('player_first_name'),
          player_birth_date: data.get('player_birth_date'),
          jersey_size: data.get('jersey_size'),
          experience_level: data.get('experience_level'),
          friend_request: data.get('friend_request'),
          accepted_guarantee: true,
          accepted_refund_policy: true
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.checkout_url) {
        throw new Error(payload.error || 'We could not start signup.');
      }
      location.href = payload.checkout_url;
    } catch (err) {
      error.textContent = err.message || 'We could not confirm your signup. Please try again.';
      sending = false;
      send.disabled = false;
      send.textContent = 'Save card and sign up';
    }
  });

  loadEvents().catch(err => {
    error.textContent = err.message || 'Could not load tournaments.';
    send.disabled = true;
  });
})();
