// home.js — accesso, elenco dei piani, import (bottone + trascina il file sulla pagina).
import { state } from '../utils/state.js';
import { $, esc, icon, toast } from '../utils/dom.js';
import { progress, nextSession, lastActivity, relativeDay } from '../logic/planStats.js';
import { importFile, importExample } from './importPlan.js';
import { newPlanForm, newPlanChooser } from '../ui/planForms.js';
import { emptyPlanRecord } from '../logic/planEdit.js';
import { isPermissionError } from '../data/FirebaseStore.js';

let navigate = () => {};

export function initHome(nav) {
  navigate = nav;
  $('#btn-google').onclick = () => signIn('google');
  $('#btn-guest').onclick = () => signIn('guest');
  $('#btn-upgrade').onclick = () => signIn('google');
  $('#btn-signout').onclick = () => state.store.signOut();
  $('#btn-new').onclick = choosePlan;
  $('#file-input').onchange = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    const id = await importFile(f);
    if (id) navigate(id);
  };
  initDropZone();
}

/**
 * "Nuovo piano": foglio con Manuale / Importa .csv / Scarica modello (+ "i" col formato e il piano di esempio).
 * Il selettore del file si apre DENTRO il clic (iPhone non lo apre da codice asincrono): lo fa il foglio stesso.
 */
async function choosePlan() {
  const choice = await newPlanChooser({ pickFile: () => $('#file-input').click() });
  if (choice === 'manual') return createPlan();
  if (choice === 'example') { const id = await importExample(); if (id) navigate(id); }
}

/** Nuovo piano da zero: nome, settimane, giorni → si apre in modifica. */
async function createPlan() {
  const v = await newPlanForm();
  if (!v) return;
  try {
    const id = await state.store.createPlan(emptyPlanRecord(v));
    state.openInEdit = true;
    navigate(id);
  } catch (err) {
    console.error(err);
    toast('Creazione non riuscita: ' + (err.message || err), 'error');
  }
}

async function signIn(kind) {
  try {
    if (kind === 'google') await state.store.signInGoogle();
    else await state.store.signInGuest();
  } catch (err) {
    if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') return;
    console.error(err);
    const msg = err?.code === 'auth/operation-not-allowed'
      ? 'Metodo di accesso non attivo in Firebase (Authentication → Sign-in method)'
      : 'Accesso non riuscito: ' + (err?.message || err);
    toast(msg, 'error');
  }
}

function initDropZone() {
  let depth = 0;
  const canDrop = () => state.user && state.route.view === 'home';
  document.addEventListener('dragenter', (e) => {
    if (!canDrop() || !e.dataTransfer?.types?.includes('Files')) return;
    depth++; document.body.classList.add('dragging');
  });
  document.addEventListener('dragleave', () => {
    if (depth > 0 && --depth === 0) document.body.classList.remove('dragging');
  });
  document.addEventListener('dragover', (e) => { if (canDrop()) e.preventDefault(); });
  document.addEventListener('drop', async (e) => {
    if (!canDrop()) return;
    e.preventDefault();
    depth = 0; document.body.classList.remove('dragging');
    const id = await importFile(e.dataTransfer.files?.[0]);
    if (id) navigate(id);
  });
}

export function renderAuth() {
  const u = state.user;
  const local = state.store?.mode === 'local';
  $('#auth-panel').hidden = !!u;
  $('#home-main').hidden = !u;
  $('#user-chip').hidden = !u || local;
  $('#local-banner').hidden = !local;
  if (!u) return;
  $('#user-name').textContent = u.name;
  $('#btn-upgrade').hidden = !u.isGuest;
  $('#guest-note').hidden = !u.isGuest;
}

export function renderHome() {
  renderAuth();
  if (!state.user) return;
  const list = $('#plan-list');
  if (state.plansError) {
    list.innerHTML = `<p class="empty error">${esc(state.plansError)}</p>`;
    return;
  }
  if (!state.plansLoaded) { list.innerHTML = '<p class="empty mute">Carico i piani…</p>'; return; }

  const plans = Object.entries(state.plans)
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  $('#plans-count').textContent = plans.length ? `${plans.length}` : '';
  if (!plans.length) {
    list.innerHTML = `
      <div class="empty-state">
        <p><strong>Nessun piano ancora.</strong></p>
        <p class="mute">Tocca “Nuovo piano” per crearne uno a mano o importarlo da un file .csv.</p>
      </div>`;
    return;
  }

  list.innerHTML = plans.map(p => {
    const pr = progress(p);
    const next = nextSession(p);
    const last = lastActivity(p);
    return `
      <a class="plan-card" href="#/piano/${encodeURIComponent(p.id)}">
        <div class="plan-card-top">
          <h3>${esc(p.title)}</h3>
          ${ring(pr.pct)}
        </div>
        <div class="plan-card-bar"><span style="width:${pr.pct}%"></span></div>
        <p class="plan-card-meta"><strong>${pr.done}</strong> / ${pr.total} sedute${last ? ` · ultima ${esc(relativeDay(last))}` : ''}</p>
        <p class="plan-card-next">${!pr.total
          ? '<span class="mute">Piano vuoto: aggiungi le sedute</span>'
          : next
            ? `<span class="mute">Prossima</span> Sett. ${esc(next.week)} · ${esc(next.day)} — ${esc(next.type || next.workout || 'da definire')}`
            : `<span class="done-tag">${icon('check')} Piano completato</span>`}</p>
      </a>`;
  }).join('');
}

function ring(pct) {
  const r = 17, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 40 40" aria-label="${pct}% completato">
    <circle cx="20" cy="20" r="${r}" class="ring-track"/>
    <circle cx="20" cy="20" r="${r}" class="ring-fill" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"/>
    <text x="20" y="21">${pct}%</text></svg>`;
}

export function plansErrorMessage(err) {
  return isPermissionError(err)
    ? 'Il database ha rifiutato la lettura: controlla le regole in Firebase (database.rules.json).'
    : 'Non riesco a leggere i piani: ' + (err?.message || err);
}
