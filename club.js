(() => {
  'use strict';
  const one = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  const nav = one('#links');
  const menu = one('.menu');
  const entry = one('#entry');
  const form = one('#interest');
  const preview = one('#preview-note');
  const done = one('#confirmation');
  const title = one('#entry-title');
  const error = one('#err');
  const send = one('#interest [type=submit]');
  const sports = all('input[name=sports]');
  const controls = all('input[name=role]');
  // Netlify's form parser removes data-netlify only on a processed form.
  // On a static mirror the form stays in preview and no request is made.
  const live = location.protocol === 'https:' && !form.hasAttribute('data-netlify') &&
    !!form.querySelector('[name="form-name"]');
  let sending = false;
  function showMenu(open) {
    nav.classList.toggle('open',open);
    menu.setAttribute('aria-expanded',String(open));
  }
  menu.addEventListener('click',() => showMenu(!nav.classList.contains('open')));
  document.addEventListener('click',ev => {
    if (!menu.contains(ev.target)) showMenu(false);
  });
  document.addEventListener('keydown',ev => {
    if (ev.key === 'Escape' && nav.classList.contains('open')) {
      showMenu(false);
      menu.focus();
    }
  });
  one('[data-privacy]').addEventListener('click', () => one('#privacy').showModal());
  all('[data-close]').forEach(btn => btn.addEventListener('click',() => {
    if (!sending) btn.closest('dialog').close();
  }));
  all('dialog').forEach(d => d.addEventListener('click',ev => {
    if (d !== ev.target || sending) return;
    const b = d.getBoundingClientRect();
    if(ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom) d.close();
  }));
  entry.addEventListener('cancel', ev => {if (sending) ev.preventDefault();});
  entry.addEventListener('close', () => {form.reset();one('#ticket-sports').textContent='';});
  function syncLabels(){
    const coach = form.elements.role.value === 'Coach';
    title.textContent = coach ? 'Coach a tournament' : 'Get updates';
    send.textContent = !live ? 'Preview request' : coach ? 'Get coaching updates' : 'Join the interest list';
  }
  controls.forEach(r => r.addEventListener('change', syncLabels));
  function openSignup(sport,place) {
    form.reset();
    form.elements.role.value = sport === 'Coach' ? 'Coach' : 'Family';
    sports.forEach(item => item.checked = item.value === sport);
    form.elements.area.value = place || 'Both';
    preview.hidden = live;
    error.textContent = '';
    form.hidden = false;
    done.hidden = true;
    syncLabels();
    entry.showModal();
    entry.scrollTop=0;
  }
  all('[data-join]').forEach(link=>link.addEventListener('click',ev=>{
    ev.preventDefault();
    openSignup(link.dataset.join,link.dataset.place);
  }));
  form.addEventListener('change',()=>{error.textContent='';});
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if(sending) return;
    const data = new FormData(form);
    const selected = data.getAll('sports');
    if(!selected.length){
      error.textContent='Choose at least one sport.';
      sports[0].focus();
      return;
    }
    if(data.get('organization-url')) return;
    error.textContent='';
    if(live){
      const ctl = new AbortController();
      const timer = setTimeout(()=>ctl.abort(),15000);
      sending = true;
      send.disabled = true;
      send.textContent = 'Sending…';
      data.set('sports',selected.join(', '));
      try{
        const response = await fetch('/',{
          method:'POST',body:new URLSearchParams(data),
          headers:{'Content-Type':'application/x-www-form-urlencoded'},
          signal:ctl.signal
        });
        if(!response.ok) throw new Error('Request unsuccessful');
      }catch{
        error.textContent='We couldn’t confirm your request. Please try again.';
        return;
      }finally{
        clearTimeout(timer);
        sending = false;
        send.disabled = false;
        syncLabels();
      }
    }
    title.textContent = live ? 'You’re on the list.' : 'Request preview';
    one('#ticket-role').textContent=data.get('role') === 'Coach' ? 'Coaching opportunities' : 'Family tournament alerts';
    one('#ticket-sports').textContent=selected.join(' · ');
    one('#ticket-place').textContent=data.get('area') === 'Both' ? 'Brooklyn and Manhattan' : data.get('area');
    one('#confirmation-text').textContent=live ? 'We’ll email you when there’s a match. No spot has been reserved and no payment is due.' : 'This is a preview. Nothing was submitted or saved.';
    form.reset();
    form.hidden=true;
    done.hidden=false;
    done.focus();
    entry.scrollTop=0;
  });
  // The second domain leads straight into the club interest flow.
  if(location.hash === '#interest' || location.hash === '#coach-interest' ||
    (/^(www\.)?doubleagents\.club$/i.test(location.hostname) && !location.hash)){
    openSignup(location.hash === '#coach-interest' ? 'Coach' : '', '');
  }
})();
