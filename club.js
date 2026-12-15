(() => {
  'use strict';
  const nav = document.querySelector('#links');
  const menu = document.querySelector('.menu');
  function showMenu(open) {
    nav.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
  }
  menu.addEventListener('click', () => showMenu(!nav.classList.contains('open')));
  document.addEventListener('click', ev => {
    if (!menu.contains(ev.target)) showMenu(false);
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && nav.classList.contains('open')) {
      showMenu(false);
      menu.focus();
    }
  });
  // Static hosting (GitHub Pages) has no form backend. This page never sends or stores
  // anything and never shows a success message. Wire a verified endpoint before enabling the form.
  document.querySelector('#interest-form').addEventListener('submit', ev => ev.preventDefault());
})();
