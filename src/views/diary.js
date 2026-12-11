// diary.js — Diario: tutte le sedute fatte di tutti i piani, dalla più recente, divise per mese.
// Ricerca nelle note (e tipo, allenamento, piano), filtro "Con note"; toccando una voce si apre la seduta nel suo piano.
import { state } from '../utils/state.js';
import { $, esc, icon, toast, download } from '../utils/dom.js';
import { diaryEntries, filterDiary, groupDiaryByMonth, diaryDay, typeTone, paceSec, formatPace, fatigueLabel, diaryToCsv, diaryFileName } from '../logic/planStats.js';
import { formatDistance, formatDuration } from '../logic/csvPlan.js';

let goHome = () => {}, openSession = () => {};
let query = '', onlyNotes = false;

export function initDiary(nav) {
  goHome = nav.goHome;
  openSession = nav.openSession;
  const view = $('#view-diary');
  view.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'home') goHome();
    if (b.dataset.act === 'notes') { onlyNotes = !onlyNotes; renderDiary(); }
    if (b.dataset.act === 'clear') { query = ''; renderDiary(); $('#diary-q')?.focus(); }
    if (b.dataset.act === 'export') exportCsv();
    if (b.dataset.act === 'entry') openSession(b.dataset.plan, b.dataset.sid);
  });
  view.addEventListener('input', (e) => {
    if (e.target.id !== 'diary-q') return;
    query = e.target.value;
    renderList();
  });
}

export function renderDiary() {
  const root = $('#diary-root');
  if (!root) return;
  document.title = 'Diario · Run Tracker';
  const all = diaryEntries(state.plans);
  root.innerHTML = `
    <header class="plan-head">
      <button class="icon-btn" data-act="home" aria-label="Torna alla home">${icon('back')}</button>
      <h1 class="plan-title diary-title">Diario <span class="count">${all.length || ''}</span></h1>
      ${all.length ? `<button class="btn ghost diary-export" type="button" data-act="export" aria-label="Esporta il diario in .csv">${icon('download')}<span>Esporta</span></button>` : ''}
    </header>
    ${all.length ? `
    <div class="diary-tools">
      <label class="diary-search">${icon('search')}
        <input id="diary-q" type="search" placeholder="Cerca nelle note, es. ginocchio" value="${esc(query)}" autocomplete="off" enterkeyhint="search" aria-label="Cerca nel diario">
      </label>
      <button class="chip${onlyNotes ? ' on' : ''}" type="button" data-act="notes" aria-pressed="${onlyNotes}">Con note</button>
    </div>` : ''}
    <div id="diary-list"></div>`;
  renderList();
}

/** Le sedute mostrate ora (rispettano ricerca e "Con note"). */
function shown() {
  let list = filterDiary(diaryEntries(state.plans), query);
  if (onlyNotes) list = list.filter(e => e.notes.trim());
  return list;
}

function exportCsv() {
  const list = shown();
  if (!list.length) { toast('Nessuna seduta da esportare', 'error'); return; }
  download(diaryFileName(), diaryToCsv(list));
  const filtered = list.length < diaryEntries(state.plans).length;
  toast(`Diario esportato: ${list.length} ${list.length === 1 ? 'seduta' : 'sedute'}${filtered ? ' (quelle trovate)' : ''}`, 'ok');
}

function renderList() {
  const box = $('#diary-list');
  if (!box) return;
  const all = diaryEntries(state.plans);
  if (!state.plansLoaded) { box.innerHTML = '<p class="empty mute">Carico…</p>'; return; }
  if (!all.length) {
    box.innerHTML = `<div class="empty-state"><p><strong>Il diario è vuoto.</strong></p>
      <p class="mute">Ogni seduta che segni come fatta finisce qui, con data, km, tempo, fatica e note.</p></div>`;
    return;
  }
  const list = shown();
  if (!list.length) {
    box.innerHTML = `<div class="empty-state"><p><strong>Nessuna seduta trovata.</strong></p>
      ${query ? `<p><button class="link-btn" type="button" data-act="clear">Cancella la ricerca</button></p>` : ''}</div>`;
    return;
  }
  box.innerHTML = `${query || onlyNotes ? `<p class="mute diary-found">${list.length} ${list.length === 1 ? 'seduta' : 'sedute'}</p>` : ''}
    ${groupDiaryByMonth(list).map(g => `
      <section class="diary-month">
        <h2 class="diary-month-title">${esc(g.label)}</h2>
        <ol class="diary-entries">${g.items.map(entryHtml).join('')}</ol>
      </section>`).join('')}`;
}

function entryHtml(e) {
  const day = diaryDay(e.date);
  const meta = [];
  if (e.distance != null) meta.push(`${formatDistance(e.distance)} km`);
  if (e.duration != null) meta.push(formatDuration(e.duration));
  const pc = paceSec(e.distance, e.duration);
  if (pc != null) meta.push(`${formatPace(pc)} /km`);
  if (e.fatigue != null) meta.push(`${icon('flame')} ${e.fatigue}/10 · ${fatigueLabel(e.fatigue)}`);
  return `
    <li class="d-entry tone-${typeTone(e.type)}">
      <button class="d-link" type="button" data-act="entry" data-plan="${esc(e.planId)}" data-sid="${esc(e.sid)}">
        <span class="d-date">${day ? `<span class="d-wd">${day.wd}</span><strong>${day.d}</strong>` : '<span class="d-wd">—</span>'}</span>
        <span class="d-body">
          <span class="d-top"><strong>${esc(e.type || e.day || 'Seduta')}</strong></span>
          <span class="d-plan">${esc(e.planTitle)} · Sett. ${esc(e.week)}${e.day ? ' · ' + esc(e.day) : ''}</span>
          ${meta.length ? `<span class="d-meta">${meta.map(m => `<span class="nowrap">${m.includes('<svg') ? m : esc(m)}</span>`).join('<span class="dot">·</span>')}</span>` : ''}
          ${e.notes ? `<span class="d-notes">${esc(e.notes)}</span>` : ''}
        </span>
        ${icon('chevron', 'd-go')}
      </button>
    </li>`;
}
