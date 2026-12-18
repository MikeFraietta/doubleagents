(() => {
  'use strict';
  const config = window.DA_SIGNUP || { live: false, apiBase: '' };
  const title = document.querySelector('#title');
  const status = document.querySelector('#status');
  const button = document.querySelector('#cancel-btn');
  const token = new URLSearchParams(location.search).get('token') || '';

  async function load() {
    if (!config.live || !config.apiBase) {
      title.textContent = 'Preview only.';
      status.textContent = 'Cancel links work after signup is opened.';
      return;
    }
    if (!token) {
      title.textContent = 'Link not valid.';
      status.textContent = 'This cancel link is missing a token.';
      return;
    }
    const response = await fetch(config.apiBase.replace(/\/+$/, '') + '/cancel?token=' + encodeURIComponent(token));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      title.textContent = 'Link not valid.';
      status.textContent = data.error || 'This cancel link is not valid.';
      return;
    }
    title.textContent = data.player_first_name + ' · ' + data.event_name;
    if (!data.can_cancel) {
      status.textContent = 'This signup can no longer be cancelled online.';
      return;
    }
    status.textContent = 'You can cancel now. The card will not be charged.';
    button.hidden = false;
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const response = await fetch(config.apiBase.replace(/\/+$/, '') + '/cancel', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not cancel.');
      title.textContent = 'Signup cancelled.';
      status.textContent = 'No charge was made.';
      button.hidden = true;
    } catch (err) {
      status.textContent = err.message || 'Could not cancel. Please try again.';
      button.disabled = false;
    }
  });

  load().catch(() => {
    title.textContent = 'Link not valid.';
    status.textContent = 'We could not check this cancel link.';
  });
})();
