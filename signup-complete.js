(() => {
  'use strict';
  const config = window.DA_SIGNUP || { live: false, apiBase: '' };
  const title = document.querySelector('#title');
  const status = document.querySelector('#status');
  const params = new URLSearchParams(location.search);
  const sessionId = params.get('session_id');

  async function run() {
    if (!config.live || !config.apiBase) {
      title.textContent = 'Preview only.';
      status.textContent = 'Signup is not open yet. Nothing was saved or charged.';
      return;
    }
    if (!sessionId) {
      title.textContent = 'Signup not confirmed.';
      status.textContent = 'We could not confirm this signup. Please try again from the signup form.';
      return;
    }
    const path = params.get('paid') === '1' ? '/signups/complete?session_id=' : '/signups/complete?session_id=';
    const response = await fetch(config.apiBase.replace(/\/+$/, '') + path + encodeURIComponent(sessionId));
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      title.textContent = 'Signup not confirmed.';
      status.textContent = data.error || 'We could not confirm this signup. Please try again.';
      return;
    }
    if (params.get('paid') === '1') {
      title.textContent = 'Payment received.';
      status.textContent = 'Thanks. We confirmed the payment for ' + (data.player_first_name || 'your player') + '.';
      return;
    }
    title.textContent = 'Card saved.';
    status.textContent = (data.player_first_name || 'Your player') +
      ' is signed up for ' + (data.event_name || 'the tournament') +
      '. The card is saved and has not been charged. If we don\'t play, you don\'t pay. A confirmation email includes a free cancel link you can use any time before the team forms.';
  }

  run().catch(() => {
    title.textContent = 'Signup not confirmed.';
    status.textContent = 'We could not confirm this signup. Please try again.';
  });
})();
