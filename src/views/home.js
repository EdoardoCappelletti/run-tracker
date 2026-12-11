// home.js — accesso, elenco dei piani, import (bottone + trascina il file sulla pagina).
import { state } from '../utils/state.js';
import { $, esc, icon, toast } from '../utils/dom.js';
import {
  progress, nextSession, lastActivity, relativeDay, focusPlan, weekStrip, dayShort, typeTone, yearTotals, pinnedPlanId, isHiddenPlan,
} from '../logic/planStats.js';
import { completeSession, skipSession } from '../ui/doneFlow.js';
import { createNextPlan } from '../ui/nextPlan.js';
import { openTimer } from '../ui/timer.js';
import { nextPlanTitle } from '../logic/planEdit.js';
import { formatDistance, formatDuration } from '../logic/csvPlan.js';
import { importFile, importExample } from './importPlan.js';
import { newPlanForm, newPlanChooser } from '../ui/planForms.js';
import { emptyPlanRecord } from '../logic/planEdit.js';
import { useTemplate, chooseRecommended } from '../ui/recommended.js';
import { addExtraSession } from '../ui/extraSession.js';
import { goalCard, editGoal } from '../ui/weekGoal.js';
import { shoesCard, manageShoes } from '../ui/shoes.js';
import { isPermissionError } from '../data/FirebaseStore.js';
import { authSheet, authMessage, isCancelled } from '../ui/authForms.js';
import { askConfirm } from '../ui/dialogs.js';

let navigate = () => {};

export function initHome(nav) {
  navigate = nav;
  $('#btn-signup').onclick = () => authSheet(state.store, 'signup');
  $('#btn-signin').onclick = () => authSheet(state.store, 'signin');
  $('#btn-google').onclick = signInGoogle;
  $('#btn-signout').onclick = async () => {
    const n = state.store.pendingCount?.() || 0;
    if (n && !await askConfirm({
      title: 'Modifiche non sincronizzate',
      message: `Hai ${n === 1 ? '1 modifica' : n + ' modifiche'} non ancora inviate (manca la rete). Se esci adesso le perdi.`,
      ok: 'Esci comunque', danger: true,
    })) return;
    state.store.signOut();
  };
  $('#btn-new').onclick = choosePlan;
  $('#next-up').onclick = onNextUp;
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
  if (choice?.template) return useTemplate(choice.template, navigate);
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

async function signInGoogle() {
  try {
    await state.store.signInGoogle();
  } catch (err) {
    if (isCancelled(err)) return;
    console.error(err);
    toast(authMessage(err), 'error');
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
  $('#user-name').title = u.email || u.name;
}

export function renderHome() {
  renderAuth();
  if (!state.user) return;
  const list = $('#plan-list');
  $('#next-up').innerHTML = '';
  if (state.plansError) {
    list.innerHTML = `<p class="empty error">${esc(state.plansError)}</p>`;
    return;
  }
  if (!state.plansLoaded) { list.innerHTML = '<p class="empty mute">Carico i piani…</p>'; return; }
  const goal = goalCard(state.plans), shoes = shoesCard(state.plans);
  const adds = [
    goal ? '' : `<button class="extra-add" type="button" data-act="goal">${icon('target')} Obiettivo della settimana</button>`,
    `<button class="extra-add" type="button" data-act="extra">${icon('plus')} Seduta fuori piano</button>`,
    shoes ? '' : `<button class="extra-add" type="button" data-act="shoes">${icon('shoe')} Le mie scarpe</button>`,
  ].filter(Boolean);
  $('#next-up').innerHTML = nextUpCard(focusPlan(state.plans)) + goal + yearCard(yearTotals(state.plans)) + shoes
    + `<div class="home-adds n${adds.length}">${adds.join('')}</div>`;

  const plans = Object.entries(state.plans)
    .map(([id, p]) => ({ id, ...p }))
    .filter(p => !isHiddenPlan(p))   // sedute fuori piano e impostazioni non sono piani da mostrare
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  // completati (tutte le sedute fatte o saltate) in una sezione a parte, chiusa di default
  const isDone = (p) => progress(p).total > 0 && !nextSession(p);
  // il piano fissato va in testa
  const pin = pinnedPlanId(state.plans);
  const active = plans.filter(p => !isDone(p)).sort((a, b) => (b.id === pin) - (a.id === pin));
  const done = plans.filter(isDone)
    .sort((a, b) => (lastActivity(b) || '').localeCompare(lastActivity(a) || '') || (b.updatedAt || 0) - (a.updatedAt || 0));

  $('#plans-count').textContent = active.length ? `${active.length}` : '';
  const doneBox = $('#done-plans');
  doneBox.innerHTML = done.length ? `
    <details class="done-plans"${doneOpen ? ' open' : ''}>
      <summary><span class="done-plans-title">${icon('check')} Completati <span class="count">${done.length}</span></span>${icon('chevron', 'done-plans-chev')}</summary>
      <div class="plan-list">${done.map(planCard).join('')}</div>
    </details>` : '';
  doneBox.querySelector('details')?.addEventListener('toggle', (e) => { doneOpen = e.target.open; });

  if (!active.length) {
    list.innerHTML = plans.length ? `
      <div class="empty-state">
        <p><strong>Nessun piano in corso.</strong></p>
        <p class="mute">Tocca “Nuovo piano” per iniziarne uno: trovi anche i piani consigliati. I piani finiti sono qui sotto.</p>
      </div>` : `
      <div class="empty-state">
        <p><strong>Nessun piano ancora.</strong></p>
        <p class="mute">Tocca “Nuovo piano”: scegli un piano consigliato, creane uno a mano o importalo da un file .csv.</p>
      </div>`;
    return;
  }
  list.innerHTML = active.map(planCard).join('');
}

let doneOpen = false;

function planCard(p) {
  const pr = progress(p);
  const next = nextSession(p);
  const last = lastActivity(p);
  return `
      <a class="plan-card${!next && pr.total ? ' finished' : ''}" href="#/piano/${encodeURIComponent(p.id)}">
        <div class="plan-card-top">
          <h3>${p.pinnedAt ? `<span class="pin-tag" title="Fissato in cima">${icon('pin')}<span class="sr-only">Fissato in cima:</span></span>` : ''}${esc(p.title)}</h3>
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
}

/** Riga dei totali dell'anno (solo se nell'anno c'è almeno una seduta fatta). */
function yearCard(t) {
  if (!t.sessions) return '';
  const hours = t.min >= 600 ? `${Math.round(t.min / 60)} h` : formatDuration(t.min);
  const items = [
    [t.sessions, t.sessions === 1 ? 'seduta' : 'sedute'],
    t.km ? [formatDistance(t.km), 'km'] : null,
    t.min ? [hours, 'di allenamento'] : null,
  ].filter(Boolean);
  return `
      <section class="year-card" aria-label="Totali del ${t.year}">
        <span class="year-label">Nel ${t.year}</span>
        <div class="year-items">${items.map(([v, l]) => `<span class="year-item"><strong>${esc(v)}</strong> ${esc(l)}</span>`).join('')}</div>
        <a class="year-link" href="#/diario">${icon('book')} Diario ${icon('chevron')}</a>
      </section>`;
}

/** Riquadro "Prossima seduta" in cima alla home: Fatta con un tocco + riga della settimana. */
function nextUpCard(f) {
  if (!f) return '';
  const { id, plan, next } = f;
  const href = `#/piano/${encodeURIComponent(id)}`;
  if (!next) {
    return `
      <h2 class="block-title">Prossima seduta</h2>
      <section class="next-up finished" aria-label="Piano completato">
        <p class="next-up-label">${esc(plan.title)}</p>
        <h2 class="next-up-title">Piano completato ${icon('check')}</h2>
        <p class="next-up-workout mute">Non ci sono altre sedute da fare. Continua con una copia di questo piano, senza progressi: “${esc(nextPlanTitle(plan.title))}”.</p>
        <div class="next-up-actions">
          <button class="btn primary" type="button" data-act="next-plan" data-plan="${esc(id)}">${icon('plus')} Crea il successivo</button>
          <a class="btn ghost" href="${href}">Apri piano</a>
        </div>
        <button class="next-up-open" type="button" data-act="recommended">oppure scegli un piano consigliato ${icon('chevron')}</button>
      </section>`;
  }
  const w = weekStrip(plan);
  const strip = w ? `
        <div class="week-strip" role="img" aria-label="Settimana ${esc(w.week)}: ${w.done} di ${w.total} sedute fatte">
          <span class="week-strip-label">Sett. ${esc(w.week)}</span>
          <ol class="week-dots">${w.items.map(i => `
            <li class="wd ${i.state}${i.optional ? ' optional' : ''}" title="${esc([i.day, i.type].filter(Boolean).join(' · '))}">
              <span class="wd-dot">${i.state === 'done' ? icon('check') : i.state === 'skipped' ? '<i class="wd-skip"></i>' : ''}</span>
              <span class="wd-day">${esc(dayShort(i.day))}</span>
            </li>`).join('')}
          </ol>
        </div>
        <p class="week-sum">${[
          `<strong>${w.done} di ${w.total}</strong> ${w.total === 1 ? 'seduta fatta' : 'sedute fatte'}`,
          w.km ? `${esc(formatDistance(w.km))} km` : '',
          w.min ? esc(formatDuration(w.min)) : '',
          w.skipped ? `${w.skipped} ${w.skipped === 1 ? 'saltata' : 'saltate'}` : '',
        ].filter(Boolean).join('<span class="dot">·</span>')}</p>` : '';
  return `
      <h2 class="block-title">Prossima seduta</h2>
      <section class="next-up tone-${typeTone(next.type)}" aria-label="Prossima seduta">
        <p class="next-up-label">Sett. ${esc(next.week)}${next.day ? ' · ' + esc(next.day) : ''}</p>
        <h2 class="next-up-title">${esc(next.type || next.day || 'Seduta')}</h2>
        <p class="next-up-workout">${next.workout ? esc(next.workout) : '<em class="mute">Allenamento da definire</em>'}</p>
        <a class="next-up-plan" href="${href}">${plan.pinnedAt ? `<span class="pin-tag" title="Fissato in cima">${icon('pin')}</span>` : ''}${esc(plan.title)}</a>
        ${strip}
        <div class="next-up-actions">
          <button class="btn primary" type="button" data-act="home-timer" data-plan="${esc(id)}" data-sid="${esc(next.id)}">${icon('play')} Avvia</button>
          <button class="btn ghost" type="button" data-act="home-done" data-plan="${esc(id)}" data-sid="${esc(next.id)}">${icon('check')} Fatta</button>
        </div>
        <div class="next-up-links">
          <a class="next-up-open" href="${href}">Apri piano ${icon('chevron')}</a>
          <button class="next-up-open" type="button" data-act="home-skip" data-plan="${esc(id)}" data-sid="${esc(next.id)}">Salta questa seduta</button>
        </div>
      </section>`;
}

/** "Fatta" dalla home: segna fatta, poi fatica e note (stesso flusso del piano), con Annulla. */
async function onNextUp(e) {
  const tm = e.target.closest('[data-act="home-timer"]');
  if (tm) return openTimer(tm.dataset.plan, tm.dataset.sid);
  const sk = e.target.closest('[data-act="home-skip"]');
  if (sk) {
    const planId = sk.dataset.plan;
    const write = (u) => state.store.updatePlan(planId, u).catch((err) => { toast('Salvataggio non riuscito: ' + (err.message || err), 'error'); throw err; });
    sk.disabled = true;
    try { await skipSession(sk.dataset.sid, state.plans?.[planId]?.sessions?.[sk.dataset.sid], write); } catch { sk.disabled = false; }
    return;
  }
  if (e.target.closest('[data-act="recommended"]')) return chooseRecommended(navigate);
  if (e.target.closest('[data-act="extra"]')) return addExtraSession();
  if (e.target.closest('[data-act="goal"]')) return editGoal();
  if (e.target.closest('[data-act="shoes"]')) return manageShoes(!shoesCard(state.plans));
  const np = e.target.closest('[data-act="next-plan"]');
  if (np) return createNextPlan(state.plans?.[np.dataset.plan]);
  const btn = e.target.closest('[data-act="home-done"]');
  if (!btn) return;
  const planId = btn.dataset.plan, sid = btn.dataset.sid;
  const s = state.plans?.[planId]?.sessions?.[sid];
  if (!s || s.done) return;
  btn.disabled = true;
  const write = (u) => state.store.updatePlan(planId, u).catch((err) => {
    console.error(err);
    toast('Salvataggio non riuscito: ' + (err.message || err), 'error');
    throw err;
  });
  try { await completeSession(sid, s, write); } catch { btn.disabled = false; }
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
