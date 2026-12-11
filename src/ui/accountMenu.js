// accountMenu.js — menu a tendina in alto a destra (avatar): profilo, scarpe, diario, guida rapida, esci.
import { state } from '../utils/state.js';
import { $ } from '../utils/dom.js';
import { getProfile, displayName, initials } from '../logic/profile.js';
import { manageShoes } from './shoes.js';
import { shoesList } from '../logic/planStats.js';
import { startTour } from './tour.js';

let open = false;

function setOpen(v, focusBtn = false) {
  open = v;
  const menu = $('#account-menu'), btn = $('#btn-account');
  if (!menu || !btn) return;
  menu.hidden = !v;
  btn.setAttribute('aria-expanded', String(v));
  if (v) menu.querySelector('.menu-item')?.focus({ preventScroll: true });
  else if (focusBtn) btn.focus({ preventScroll: true });
}

export function closeAccountMenu() { if (open) setOpen(false); }

export function initAccountMenu() {
  const btn = $('#btn-account'), menu = $('#account-menu');
  btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!open); });
  menu.addEventListener('click', (e) => {
    const it = e.target.closest('[data-menu]');
    if (!it) return;
    setOpen(false);
    if (it.dataset.menu === 'shoes') manageShoes(!shoesList(state.plans).length);
    if (it.dataset.menu === 'tour') { if (location.hash && location.hash !== '#/') location.hash = '#/'; setTimeout(startTour, 120); }
  });
  document.addEventListener('click', (e) => { if (open && !e.target.closest('#user-chip')) setOpen(false); });
  document.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false, true); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {   // frecce tra le voci
      e.preventDefault();
      const items = [...menu.querySelectorAll('.menu-item:not([hidden])')];
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  });
  window.addEventListener('hashchange', () => setOpen(false));
}

/** Aggiorna avatar, nome ed email (dal profilo se c'è, altrimenti dall'account). */
export function renderAccount() {
  const u = state.user;
  if (!u) return;
  const local = state.store?.mode === 'local';
  const name = displayName(getProfile(state.plans), local ? { name: 'Il mio profilo' } : u);
  const ini = initials(name === 'Il mio profilo' ? (u.email || 'P') : name);
  $('#account-avatar').textContent = ini;
  $('#menu-avatar').textContent = ini;
  $('#user-name').textContent = name;
  $('#menu-name').textContent = name;
  $('#menu-email').textContent = local ? 'Salvato su questo dispositivo' : (u.email || '');
  $('#btn-account').title = u.email || name;
  $('#btn-signout').hidden = local;
}
