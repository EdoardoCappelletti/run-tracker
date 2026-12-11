// plan.js — vista di un piano: riepilogo, attività per settimana (fatto, data, fatica, note), esercizi, andamento.
import { state } from '../utils/state.js';
import { $, $$, esc, icon, toast, download, debounce } from '../utils/dom.js';
import { sortedList, planToCsv, exportFileName, formatDateIt, parseDistance, parseDuration, formatDistance, formatDuration } from '../logic/csvPlan.js';
import {
  progress, groupByWeek, nextSession, currentWeek, avgFatigue, fatigueSeries,
  typeTone, isOptional, isClosed, weeklyVolume, personalRecords, paceSec, formatPace, paceSeries, PACE_GROUP_LABEL, toggleDoneUpdates, resetUpdates, relativeDay, todayIso, undoUpdates, fatigueLabel, FATIGUE_SCALE, pinUpdates, shoesList,
} from '../logic/planStats.js';
import { askConfirm, askText, openCustom } from '../ui/dialogs.js';
import { completeSession, skipSession } from '../ui/doneFlow.js';
import { createNextPlan } from '../ui/nextPlan.js';
import { openTimer } from '../ui/timer.js';
import { moveSessionDay } from '../ui/moveDay.js';
import { repeatOfferBox, onRepeatOffer } from '../ui/weekCare.js';
import { sharePlan } from '../ui/sharePlan.js';
import { chooseRecommended } from '../ui/recommended.js';
import {
  addSessionUpdates, editSessionUpdates, deleteSessionUpdates, moveSessionUpdates,
  duplicateWeekUpdates, deleteWeekUpdates, repeatWeekUpdates, nextWeekNumber, typeSuggestions,
  addItemUpdates, editItemUpdates, deleteItemUpdates, duplicatePlanRecord,
} from '../logic/planEdit.js';
import { sessionForm, infoForm, exerciseForm } from '../ui/planForms.js';

let goHome = () => {};
let pendingRender = false;

export function initPlan(home) {
  goHome = home;
  const view = $('#view-plan');
  view.addEventListener('click', onClick);
  view.addEventListener('change', onChange);
  view.addEventListener('input', onInput);
  // con il fuoco in un campo la vista non si ridisegna (si perderebbe quel che si scrive): lo fa all'uscita
  let lastW = window.innerWidth;
  window.addEventListener('resize', debounce(() => {
    if (state.ui.tab === 'trend' && state.route.view === 'plan' && Math.abs(window.innerWidth - lastW) > 40) { lastW = window.innerWidth; renderPlan(); }
  }, 200));
  view.addEventListener('focusout', () => setTimeout(() => {
    saveNotes.flush();
    if (pendingRender && !isEditing()) renderPlan();
  }, 0));
}

const plan = () => state.plans[state.route.planId];
const write = (updates) => state.store.updatePlan(state.route.planId, updates).catch(err => {
  console.error(err);
  toast('Salvataggio non riuscito: ' + (err.message || err), 'error');
});

function isEditing() {
  const a = document.activeElement;
  return !!a && $('#view-plan').contains(a) && (a.matches('textarea') || a.matches('input[type="date"]'));
}

// ── render ──────────────────────────────────────────────────────

export function renderPlan() {
  const p = plan();
  const root = $('#plan-root');
  if (!p) {
    root.innerHTML = state.plansLoaded
      ? `<div class="empty-state"><p><strong>Piano non trovato.</strong></p><p class="mute">Forse è stato eliminato.</p><button class="btn" data-act="home">Torna ai piani</button></div>`
      : '<p class="empty mute">Carico il piano…</p>';
    return;
  }
  if (isEditing()) { pendingRender = true; renderSummary(p); return; }
  pendingRender = false;

  const edit = !!state.ui.edit;
  const hasEx = sortedList(p.exercises).length > 0 || edit;
  if (state.ui.tab === 'exercises' && !hasEx) state.ui.tab = 'sessions';
  document.title = `${p.title} · Run Tracker`;

  root.innerHTML = `
    <header class="plan-head">
      <button class="icon-btn" data-act="home" aria-label="Torna ai piani">${icon('back')}</button>
      <h1 class="plan-title" data-act="rename" title="Rinomina">${esc(p.title)}</h1>
      ${edit
        ? `<button class="btn primary small-btn" data-act="edit-toggle">${icon('check')} Fine</button>`
        : `<button class="icon-btn" data-act="edit-toggle" aria-label="Modifica piano" title="Modifica piano">${icon('edit')}</button>`}
      <div class="menu-wrap">
        <button class="icon-btn" data-act="menu" aria-label="Altre azioni" aria-haspopup="true">${icon('more')}</button>
        <div class="menu" id="plan-menu" hidden>
          <button data-act="edit-toggle">${icon('edit')} ${edit ? 'Fine modifica' : 'Modifica piano'}</button>
          <button data-act="rename">${icon('rename')} Rinomina</button>
          <button data-act="pin">${icon('pin')} ${p.pinnedAt ? 'Non fissare più' : 'Fissa in cima'}</button>
          <button data-act="share">${icon('share')} Condividi</button>
          <button data-act="duplicate">${icon('copy')} Duplica piano</button>
          <button data-act="export">${icon('download')} Esporta .csv</button>
          <button data-act="reset">${icon('reset')} Azzera progressi</button>
          <button data-act="delete" class="danger">${icon('trash')} Elimina piano</button>
        </div>
      </div>
    </header>
    ${edit ? `<div class="edit-banner">${icon('edit')}<p><strong>Modifica del piano.</strong> Tocca un’attività per cambiarla; usa i bottoni per aggiungere, spostare o eliminare.</p></div>` : ''}
    <section id="plan-summary"></section>
    ${infoBlock(p)}
    <nav class="tabs" role="tablist">
      ${tabBtn('sessions', 'Attività')}
      ${hasEx ? tabBtn('exercises', 'Esercizi') : ''}
      ${tabBtn('trend', 'Andamento')}
    </nav>
    <section id="plan-tab">${tabBody(p)}</section>`;
  renderSummary(p);
  bindChartTips();

  if (state.ui.scrollToSession) {   // arrivo dal diario: l’attività è aperta, la porto in vista
    const card = root.querySelector(`.session[data-sid="${CSS.escape(state.ui.scrollToSession)}"]`);
    state.ui.scrollToSession = null;
    card?.scrollIntoView({ block: 'center' });
  }
  if (state.ui.scrollToNext) {
    state.ui.scrollToNext = false;
    const n = nextSession(p);
    const card = n && root.querySelector(`[data-sid="${CSS.escape(n.id)}"]`);
    if (card && card.getBoundingClientRect().top > window.innerHeight * 0.8) card.scrollIntoView({ block: 'center' });
  }
}

function tabBtn(id, label) {
  const on = state.ui.tab === id;
  return `<button role="tab" aria-selected="${on}" class="tab${on ? ' on' : ''}" data-act="tab" data-tab="${id}">${label}</button>`;
}

function tabBody(p) {
  if (state.ui.tab === 'exercises') return exercisesBlock(p);
  if (state.ui.tab === 'trend') return trendBlock(p);
  return sessionsBlock(p);
}

function renderSummary(p) {
  const box = $('#plan-summary');
  if (!box) return;
  const pr = progress(p);
  const avg = avgFatigue(p);
  const next = nextSession(p);
  box.innerHTML = `
    <div class="stats">
      <div class="stat stat-main">
        <span class="stat-label">Attività fatte</span>
        <span class="stat-value">${pr.done}<small> / ${pr.total}</small></span>
        <div class="bar"><span style="width:${pr.pct}%"></span></div>
      </div>
      <div class="stat">
        <span class="stat-label">Completato</span>
        <span class="stat-value">${pr.pct}<small>%</small></span>
      </div>
      <div class="stat">
        <span class="stat-label">Fatica media</span>
        <span class="stat-value">${avg ?? '–'}${avg != null ? '<small> / 10</small>' : ''}</span>
      </div>
    </div>
    ${!pr.total ? `
    <div class="next-card empty-plan"><div class="next-text"><strong>Piano vuoto</strong><span>Aggiungi la prima attività per iniziare.</span></div>
      <button class="btn primary" data-act="add-session" data-week="1">${icon('plus')} Attività</button></div>` : next ? `${repeatOfferBox(state.route.planId, p)}
    <div class="next-card tone-${typeTone(next.type)}">
      <div class="next-text">
        <span class="next-label">Prossima attività · Sett. ${esc(next.week)} · ${esc(next.day)}</span>
        <strong>${esc(next.type || next.day || 'Attività')}</strong>
        <span>${next.workout ? esc(next.workout) : '<em class="mute">Allenamento da definire</em>'}</span>
        <span class="next-links"><button class="link-btn skip-link" type="button" data-act="move" data-sid="${esc(next.id)}">Sposta</button>
        <button class="link-btn skip-link" type="button" data-act="skip" data-sid="${esc(next.id)}">Salta questa attività</button></span>
      </div>
      <div class="next-btns">
        <button class="btn primary" data-act="timer" data-sid="${esc(next.id)}">${icon('play')} Avvia</button>
        <button class="btn ghost" data-act="done-next" data-sid="${esc(next.id)}">${icon('check')} Fatta</button>
      </div>
    </div>` : `
    <div class="next-card finished"><div class="next-text"><strong>Piano completato!</strong><span>Non ci sono altre attività da fare. Continua con una copia senza progressi.</span>
      <button class="link-btn skip-link" type="button" data-act="recommended">oppure scegli un piano consigliato</button></div>
      <button class="btn primary" data-act="next-plan">${icon('plus')} Crea il successivo</button></div>`}`;
}

function infoBlock(p) {
  const info = sortedList(p.info);
  const edit = !!state.ui.edit;
  if (!info.length && !edit) return '';
  return `<section class="info-grid">${info.map(i => `
    <div class="info-card">
      <span class="info-label">${icon('info')} ${esc(i.label)}
        ${edit ? `<span class="row-actions">
          <button class="icon-btn small" data-act="edit-info" data-id="${esc(i.id)}" aria-label="Modifica promemoria">${icon('edit')}</button>
          <button class="icon-btn small" data-act="del-info" data-id="${esc(i.id)}" aria-label="Elimina promemoria">${icon('trash')}</button></span>` : ''}</span>
      <p>${esc(i.value)}</p></div>`).join('')}
    ${edit ? `<button class="add-tile" data-act="add-info">${icon('plus')} Aggiungi promemoria <span class="mute">(es. ritmo, riscaldamento)</span></button>` : ''}</section>`;
}

function sessionsBlock(p) {
  const edit = !!state.ui.edit;
  const f = edit ? 'all' : state.ui.filter;
  if (!sortedList(p.sessions).length) {
    return `<div class="empty-state"><p><strong>Nessuna attività.</strong></p><p class="mute">Aggiungi la prima: settimana, giorno, tipo e allenamento.</p>
      <button class="btn primary" data-act="add-session" data-week="1">${icon('plus')} Aggiungi attività</button></div>`;
  }
  const cw = currentWeek(p);
  const weeks = groupByWeek(p);
  const filterBtn = (id, label) => `<button class="chip${f === id ? ' on' : ''}" data-act="filter" data-filter="${id}">${label}</button>`;
  const html = weeks.map(w => {
    const list = w.sessions.filter(s => f === 'all' || (f === 'done' ? s.done : !isClosed(s)));
    if (!list.length) return '';
    const pct = Math.round((w.closed / w.total) * 100);
    return `
      <section class="week${w.week === cw ? ' current' : ''}${w.closed === w.total ? ' complete' : ''}">
        <header class="week-head">
          <h2>Settimana ${esc(w.week)}${w.week === cw && !edit ? ' <span class="now-tag">in corso</span>' : ''}</h2>
          <span class="week-count">${w.done}/${w.total}</span>
          ${edit ? '' : `<button class="btn ghost tiny week-repeat" data-act="repeat-week" data-week="${esc(w.week)}" title="Rifai questa settimana: la copia va subito dopo" aria-label="Ripeti la settimana ${esc(w.week)}">${icon('repeat')} Ripeti</button>`}
          <div class="bar thin"><span style="width:${pct}%"></span></div>
          ${edit ? `<div class="week-actions">
            <button class="btn ghost tiny" data-act="add-session" data-week="${esc(w.week)}">${icon('plus')} Attività</button>
            <button class="btn ghost tiny" data-act="dup-week" data-week="${esc(w.week)}">${icon('copy')} Duplica settimana</button>
            <button class="btn ghost tiny danger-text" data-act="del-week" data-week="${esc(w.week)}">${icon('trash')} Elimina</button>
          </div>` : ''}
        </header>
        <ol class="sessions">${list.map(sessionCard).join('')}</ol>
      </section>`;
  }).join('');
  if (edit) {
    return `${html}<button class="add-tile" data-act="add-session" data-week="${nextWeekNumber(p)}">${icon('plus')} Aggiungi settimana ${nextWeekNumber(p)}</button>`;
  }
  return `
    <div class="filter-row">${filterBtn('all', 'Tutte')}${filterBtn('todo', 'Da fare')}${filterBtn('done', 'Fatte')}</div>
    ${html || `<p class="empty mute">${f === 'done' ? 'Nessuna attività fatta ancora.' : 'Niente da fare: piano completato.'}</p>`}`;
}

function sessionCard(s) {
  const edit = !!state.ui.edit;
  const open = !edit && state.ui.openSession === s.id;
  const meta = [];
  if (s.skipped && !s.done) meta.push('<span class="skip-tag">Saltata</span>');
  if (s.date) meta.push(`${icon('calendar')} ${esc(relativeDay(s.date))}`);
  const vol = [Number.isFinite(s.distance) ? `${formatDistance(s.distance)} km` : '', Number.isFinite(s.duration) ? formatDuration(s.duration) : ''].filter(Boolean).join(' · ');
  if (vol) meta.push(esc(vol));
  const pc = paceSec(s.distance, s.duration);
  if (pc != null) meta.push(`<span class="pace">${esc(formatPace(pc))} /km</span>`);
  if (Number.isFinite(s.fatigue)) meta.push(`${icon('flame')} ${esc(s.fatigue)}/10${fatigueLabel(s.fatigue) ? ' · ' + esc(fatigueLabel(s.fatigue)) : ''}`);
  if (s.notes && !open) meta.push(`<span class="note-snip">${esc(s.notes)}</span>`);
  return `
    <li class="session tone-${typeTone(s.type)}${s.done ? ' done' : ''}${s.skipped && !s.done ? ' skipped' : ''}${open ? ' open' : ''}${isOptional(s) ? ' optional' : ''}" data-sid="${esc(s.id)}">
      <div class="session-row">
        <button class="check" data-act="toggle" data-sid="${esc(s.id)}" role="checkbox" aria-checked="${!!s.done}"
          aria-label="${s.done ? 'Segna come da fare' : 'Segna come fatta'}: ${esc(s.day)} ${esc(s.type)}">${icon('check')}</button>
        <button class="session-main" data-act="${edit ? 'edit-session' : 'open'}" data-sid="${esc(s.id)}" ${edit ? 'aria-label="Modifica attività"' : `aria-expanded="${open}"`}>
          <span class="session-top"><span class="day">${esc(s.day || 'Giorno?')}</span>${s.type ? `<span class="type-chip tone-${typeTone(s.type)}">${esc(s.type)}</span>` : ''}</span>
          <span class="workout">${s.workout ? esc(s.workout) : '<em class="mute">Allenamento da definire</em>'}</span>
          ${meta.length ? `<span class="session-meta">${meta.join('<span class="dot">·</span>')}</span>` : ''}
        </button>
        ${edit ? `<div class="session-tools">
          <button class="icon-btn small" data-act="move" data-dir="-1" data-sid="${esc(s.id)}" aria-label="Sposta su">${icon('up')}</button>
          <button class="icon-btn small" data-act="move" data-dir="1" data-sid="${esc(s.id)}" aria-label="Sposta giù">${icon('down')}</button>
          <button class="icon-btn small danger-text" data-act="del-session" data-sid="${esc(s.id)}" aria-label="Elimina attività">${icon('trash')}</button>
        </div>` : ''}
      </div>
      ${open ? editor(s) : ''}
    </li>`;
}

/** Scelta delle scarpe nell'editor (solo attività fatte e se ci sono scarpe). */
function shoeSelect(s) {
  if (!s.done) return '';
  const list = shoesList(state.plans).filter(x => !x.retired || x.id === s.shoe);
  if (!list.length) return '';
  return `<label class="field inline"><span class="field-label">Scarpe</span>
        <select data-field="shoe" data-sid="${esc(s.id)}">
          <option value="">Nessuna</option>
          ${list.map(x => `<option value="${esc(x.id)}"${x.id === s.shoe ? ' selected' : ''}>${esc(x.name)}${x.retired ? ' (ritirate)' : ''}</option>`).join('')}
        </select></label>`;
}

function editor(s) {
  const fat = Number.isFinite(s.fatigue) ? s.fatigue : null;
  return `
    <div class="session-editor">
      <label class="field inline"><span class="field-label">Data</span>
        <input type="date" data-field="date" data-sid="${esc(s.id)}" value="${esc(s.date || '')}" max="${todayIso()}"></label>
      <div class="field"><span class="field-label">Fatica percepita</span>
        <div class="fatigue" role="radiogroup" aria-label="Fatica da 1 a 10">
          ${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `
            <button role="radio" aria-checked="${fat === n}" aria-label="${n}: ${esc(FATIGUE_SCALE[n].label)}" title="${esc(FATIGUE_SCALE[n].label)}" class="fat-btn lvl-${n}${fat === n ? ' on' : ''}" data-act="fatigue" data-sid="${esc(s.id)}" data-val="${n}">${n}</button>`).join('')}
        </div>
        <div class="fatigue-scale"><span>1 molto facile</span><span>10 al limite</span></div>
        <p class="fatigue-desc" aria-live="polite">${fat
          ? `<strong>${fat} · ${esc(FATIGUE_SCALE[fat].label)}</strong> — ${esc(FATIGUE_SCALE[fat].hint)}`
          : 'Quanto è stata dura? Pensa a quanto riuscivi a parlare mentre correvi.'}</p>
      </div>
      <div class="field-row">
        <label class="field"><span class="field-label">Km</span>
          <input data-field="distance" data-sid="${esc(s.id)}" inputmode="decimal" autocomplete="off" placeholder="es. 4,2" value="${esc(Number.isFinite(s.distance) ? formatDistance(s.distance) : '')}"></label>
        <label class="field"><span class="field-label">Durata (min)</span>
          <input data-field="duration" data-sid="${esc(s.id)}" inputmode="numeric" autocomplete="off" placeholder="40 o 1:05" value="${esc(s.duration ?? '')}"></label>
      </div>
      ${paceSec(s.distance, s.duration) != null ? `<p class="pace-line">Passo medio <strong>${esc(formatPace(paceSec(s.distance, s.duration)))} /km</strong></p>` : ''}
      ${shoeSelect(s)}
      <label class="field"><span class="field-label">Note</span>
        <textarea data-field="notes" data-sid="${esc(s.id)}" rows="2" maxlength="2000" placeholder="Come è andata? Dolori, sensazioni…">${esc(s.notes || '')}</textarea></label>
      <div class="editor-actions">
        ${s.done
          ? `<button class="btn ghost" type="button" data-act="open" data-sid="${esc(s.id)}">Chiudi</button>`
          : s.skipped
            ? `<button class="btn ghost" type="button" data-act="skip" data-sid="${esc(s.id)}">Non saltare</button>
               <button class="btn primary" type="button" data-act="done-close" data-sid="${esc(s.id)}">${icon('check')} Fatta</button>`
            : `<button class="btn ghost" type="button" data-act="move" data-sid="${esc(s.id)}">${icon('calendar')} Sposta</button>
               <button class="btn ghost" type="button" data-act="timer" data-sid="${esc(s.id)}">${icon('play')} Timer</button>
               <button class="btn ghost" type="button" data-act="skip" data-sid="${esc(s.id)}">${icon('skip')} Salta</button>
               <button class="btn primary" type="button" data-act="done-close" data-sid="${esc(s.id)}">${icon('check')} Fatta</button>`}
      </div>
    </div>`;
}

function exercisesBlock(p) {
  const ex = sortedList(p.exercises);
  const edit = !!state.ui.edit;
  const table = ex.length ? `<div class="table-wrap"><table class="ex-table">
    <thead><tr><th>Esercizio</th><th>Serie</th><th>Ripetizioni</th><th>Note</th>${edit ? '<th><span class="sr-only">Azioni</span></th>' : ''}</tr></thead>
    <tbody>${ex.map(e => `<tr><td><strong>${esc(e.name)}</strong></td><td>${esc(e.sets)}</td><td>${esc(e.reps)}</td><td class="mute">${esc(e.notes)}</td>
      ${edit ? `<td class="row-actions">
        <button class="icon-btn small" data-act="edit-ex" data-id="${esc(e.id)}" aria-label="Modifica ${esc(e.name)}">${icon('edit')}</button>
        <button class="icon-btn small danger-text" data-act="del-ex" data-id="${esc(e.id)}" aria-label="Elimina ${esc(e.name)}">${icon('trash')}</button></td>` : ''}</tr>`).join('')}</tbody>
  </table></div>` : '<p class="empty mute">Nessun esercizio: aggiungi quelli di forza o di mobilità che fai nelle attività.</p>';
  return table + (edit ? `<button class="add-tile" data-act="add-ex">${icon('plus')} Aggiungi esercizio</button>` : '');
}

// ── andamento: una serie (fatica), linea 2px + punti, griglia tenue, tooltip al passaggio ──

function trendBlock(p) {
  const pts = fatigueSeries(p);
  const weeks = groupByWeek(p);
  const weekBars = `
    <div class="chart-card">
      <h3>Attività fatte per settimana</h3>
      <div class="week-bars">${weeks.map(w => `
        <div class="wb" title="Settimana ${esc(w.week)}: ${w.done} di ${w.total}">
          <div class="wb-track"><span style="height:${Math.round((w.done / w.total) * 100)}%"></span></div>
          <span class="wb-val">${w.done}/${w.total}</span>
          <span class="wb-lab">S${esc(w.week)}</span>
        </div>`).join('')}</div>
    </div>`;
  const vol = weeklyVolume(p);
  const volCard = vol ? (() => {
    const useKm = vol.km > 0;
    const max = Math.max(...vol.weeks.map(w => useKm ? w.km : w.min), 1);
    const val = (w) => [w.km ? `${formatDistance(w.km)} km` : '', w.min ? formatDuration(w.min) : ''].filter(Boolean).join(' · ');
    const paces = Object.entries(vol.paces).map(([g, v]) => `<span class="nowrap">${esc(PACE_GROUP_LABEL[g])} <strong>${esc(formatPace(v))} /km</strong></span>`);
    return `
    <div class="chart-card">
      <h3>Km e tempo per settimana</h3>
      <p class="vol-total"><strong>${[vol.km ? `${formatDistance(vol.km)} km` : '', vol.min ? formatDuration(vol.min) : ''].filter(Boolean).join(' · ')}</strong>
        <span class="mute">in ${vol.count} ${vol.count === 1 ? 'attività' : 'attività'}</span></p>
      ${paces.length ? `<p class="vol-pace">Passo medio: ${paces.join(' · ')}</p>` : ''}
      <ul class="vol-list">${vol.weeks.map(w => `
        <li><span class="vol-w">S${esc(w.week)}</span>
          <span class="vol-track"><span style="width:${Math.round(((useKm ? w.km : w.min) / max) * 100)}%"></span></span>
          <span class="vol-v">${esc(val(w))}</span></li>`).join('')}
      </ul>
    </div>`;
  })() : '';
  const fatigueCard = pts.length < 1
    ? `<div class="chart-card"><h3>Fatica percepita</h3><p class="empty mute">Segna un’attività come fatta e dai un voto alla fatica (1–10) per vedere l'andamento.</p></div>`
    : lineChart({
      title: 'Fatica percepita', sub: '(1 = facile, 10 = al limite)',
      aria: `Fatica percepita per ognuna delle ${pts.length} attività fatte`,
      pts: pts.map(pt => ({ ...pt, v: pt.fatigue, g: 'main' })),
      top: 10, bottom: 1, ticks: [1, 4, 7, 10].map(v => ({ v, label: String(v) })),
      tip: (pt) => ({ h: `Fatica ${pt.fatigue}/10`, t: `Sett. ${pt.week} · ${pt.day}${pt.date ? ' · ' + formatDateIt(pt.date) : ''}`, s: pt.type }),
      table: { head: ['Attività', 'Tipo', 'Data', 'Fatica'], row: (pt) => [`Sett. ${pt.week} · ${pt.day}`, pt.type, formatDateIt(pt.date), pt.fatigue] },
    });
  return weekBars + volCard + recordsCard() + paceCard(p) + fatigueCard;
}

/** Record personali su tutti i piani: corsa più lunga, passo migliore, attività più lunga, settimana con più km. */
function recordsCard() {
  const r = personalRecords(state.plans);
  const here = state.route.planId;
  const where = (x) => {
    const bits = x.extra ? [x.day || ''].filter(Boolean) : [x.sid ? `Sett. ${x.week}${x.day ? ' · ' + x.day : ''}` : `Settimana ${x.week}`];
    if (x.date) bits.push(formatDateIt(x.date));
    if (x.planId !== here) bits.push(x.planTitle);
    return bits.join(' · ');
  };
  const tiles = [
    ['Corsa più lunga', r.longestRun, (v) => `${formatDistance(v)} km`],
    ['Passo migliore', r.bestPace, (v) => `${formatPace(v)} /km`],
    ['Attività più lunga', r.longestTime, (v) => formatDuration(v)],
    ['Settimana con più km', r.bestWeek, (v) => `${formatDistance(v)} km`],
  ].filter(([, x]) => x);
  if (!tiles.length) {
    return `<div class="chart-card"><h3>I tuoi record</h3><p class="empty mute">Quando segni un’attività fatta scrivi km e durata: qui compariranno corsa più lunga, passo migliore e settimana con più km.</p></div>`;
  }
  return `
    <div class="chart-card">
      <h3>I tuoi record <span class="mute">(tutti i piani)</span></h3>
      <div class="rec-grid">${tiles.map(([label, x, fmt]) => `
        <div class="rec">
          <span class="rec-label">${icon('trophy')} ${esc(label)}</span>
          <strong class="rec-val">${esc(fmt(x.value))}</strong>
          <span class="rec-where">${esc(where(x))}</span>
        </div>`).join('')}
      </div>
    </div>`;
}

/** Passo (min/km) attività per attività: corsa e camminata in due linee separate; più in alto = più veloce. */
function paceCard(p) {
  const pts = paceSeries(p);
  if (pts.length < 2) {
    return `<div class="chart-card"><h3>Passo nel tempo</h3><p class="empty mute">${pts.length
      ? 'Serve almeno un’altra attività con km e durata per vedere l’andamento del passo.'
      : 'Quando segni un’attività come fatta, scrivi km e durata: qui vedrai se il passo migliora.'}</p></div>`;
  }
  const vals = pts.map(x => x.pace);
  let lo = Math.floor(Math.min(...vals) / 60) * 60, hi = Math.ceil(Math.max(...vals) / 60) * 60;
  if (hi - lo < 120) { lo = Math.max(60, lo - 60); hi = lo + 180; }
  const step = Math.max(1, Math.ceil((hi - lo) / 60 / 4)) * 60;
  hi = lo + Math.ceil((hi - lo) / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi; v += step) ticks.push({ v, label: formatPace(v) });
  return lineChart({
    title: 'Passo nel tempo', sub: '(min/km · in alto = più veloce)',
    aria: `Passo in minuti al chilometro per ${pts.length} attività`,
    pts: pts.map(pt => ({ ...pt, v: pt.pace, g: pt.group })),
    top: lo, bottom: hi, ticks,
    legend: (g) => PACE_GROUP_LABEL[g],
    tip: (pt) => ({ h: `${formatPace(pt.pace)} /km`, t: `Sett. ${pt.week} · ${pt.day}${pt.date ? ' · ' + formatDateIt(pt.date) : ''}`, s: `${pt.type} · ${formatDistance(pt.distance)} km · ${formatDuration(pt.duration)}` }),
    table: { head: ['Attività', 'Tipo', 'Km', 'Durata', 'Passo'], row: (pt) => [`Sett. ${pt.week} · ${pt.day}`, pt.type, formatDistance(pt.distance), formatDuration(pt.duration), `${formatPace(pt.pace)} /km`] },
  });
}

/**
 * Grafico a linee disegnato alla larghezza reale (1 unità = 1 px, testi leggibili anche su telefono).
 * pts in ordine: { v, g, week, day } — una linea per gruppo g, asse x condiviso; top/bottom = valori in alto/in basso.
 */
function lineChart({ title, sub, aria, pts, top, bottom, ticks, tip, table, legend }) {
  const W = Math.round(Math.min(Math.max(($('#plan-root')?.clientWidth || 640) - 34, 280), 880)), H = 240, R = 12, T = 14, B = 34;
  const L = Math.max(30, 10 + Math.max(...ticks.map(t => t.label.length)) * 7.5);
  const n = pts.length;
  const x = (i) => n === 1 ? (L + (W - R)) / 2 : L + (i * (W - L - R)) / (n - 1);
  const y = (v) => T + ((top - v) * (H - T - B)) / (top - bottom);
  const grid = ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t.v)}" y2="${y(t.v)}" class="grid"/><text x="${L - 8}" y="${y(t.v) + 4}" class="axis" text-anchor="end">${esc(t.label)}</text>`).join('');
  const groups = [...new Set(pts.map(pt => pt.g))];
  const lines = groups.map(g => {
    const d = pts.map((pt, i) => [pt, i]).filter(([pt]) => pt.g === g)
      .map(([pt, i], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(pt.v).toFixed(1)}`).join(' ');
    return `<path d="${d}" class="line g-${g}"/>`;
  }).join('');
  const step = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(W / 80))));
  const labels = pts.map((pt, i) => (i === n - 1 || (i % step === 0 && n - 1 - i >= step * 0.75))
    ? `<text x="${x(i)}" y="${H - 12}" class="axis" text-anchor="middle">S${esc(pt.week)} ${esc(String(pt.day).slice(0, 3))}</text>` : '').join('');
  const dots = pts.map((pt, i) => `
    <g class="pt" data-i="${i}">
      <circle cx="${x(i)}" cy="${y(pt.v)}" r="14" class="hit"/>
      <circle cx="${x(i)}" cy="${y(pt.v)}" r="4.5" class="dot-mark g-${pt.g}"/>
    </g>`).join('');
  const leg = legend && groups.length > 1
    ? `<p class="chart-legend">${groups.map(g => `<span class="lg g-${g}"><i></i>${esc(legend(g))}</span>`).join('')}</p>` : '';
  return `
    <div class="chart-card">
      <h3>${esc(title)}${sub ? ` <span class="mute">${esc(sub)}</span>` : ''}</h3>
      ${leg}
      <div class="chart" data-tips="${esc(JSON.stringify(pts.map(tip)))}">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">
          ${grid}${lines}${dots}${labels}
        </svg>
        <div class="tip" hidden></div>
      </div>
      <details class="table-toggle"><summary>Vedi come tabella</summary>
        <table class="ex-table"><thead><tr>${table.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${pts.map(pt => `<tr>${table.row(pt).map(c => `<td>${esc(c ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>
      </details>
    </div>`;
}

function bindChartTips() {
  $$('#plan-tab .chart').forEach(bindTips);
}

function bindTips(chart) {
  const tips = JSON.parse(chart.dataset.tips || '[]');
  const tip = chart.querySelector('.tip');
  const show = (g) => {
    const d = tips[+g.dataset.i];
    if (!d) return;
    $$('.pt.on', chart).forEach(e => e.classList.remove('on'));
    g.classList.add('on');
    tip.replaceChildren();
    const a = document.createElement('strong'); a.textContent = d.h;
    const b = document.createElement('span'); b.textContent = d.t + (d.d ? ` · ${d.d}` : '');
    const c = document.createElement('span'); c.className = 'mute'; c.textContent = d.s;
    tip.append(a, b, c);
    tip.hidden = false;
    const box = chart.getBoundingClientRect(), r = g.querySelector('.dot-mark').getBoundingClientRect();
    const left = Math.min(Math.max(r.left - box.left + r.width / 2, 70), box.width - 70);
    tip.style.left = left + 'px';
    tip.style.top = (r.top - box.top - 8) + 'px';
  };
  chart.addEventListener('pointerover', (e) => { const g = e.target.closest('.pt'); if (g) show(g); });
  chart.addEventListener('pointerleave', () => { tip.hidden = true; $$('.pt.on', chart).forEach(e => e.classList.remove('on')); });
}

// ── eventi ──────────────────────────────────────────────────────

const saveNotes = debounce((sid, value) => write({ [`sessions/${sid}/notes`]: value.trim() || null }), 700);

async function onClick(e) {
  const btn = e.target.closest('[data-act]');
  const menu = $('#plan-menu');
  if (menu && !menu.hidden && !e.target.closest('.menu-wrap')) menu.hidden = true;
  if (!btn) return;
  const p = plan();
  const act = btn.dataset.act;
  const sid = btn.dataset.sid;

  if (act === 'repeat-offer' || act === 'repeat-dismiss') { await onRepeatOffer(btn); return; }
  switch (act) {
    case 'home': goHome(); return;
    case 'menu': menu.hidden = !menu.hidden; return;
    case 'tab': state.ui.tab = btn.dataset.tab; renderPlan(); return;
    case 'filter': state.ui.filter = btn.dataset.filter; renderPlan(); return;
    case 'open':
      saveNotes.flush();
      state.ui.openSession = state.ui.openSession === sid ? null : sid;
      renderPlan();
      return;
    case 'toggle': {
      const s = p?.sessions?.[sid];
      if (!s) return;
      const u = toggleDoneUpdates(s);
      const back = undoUpdates(s, u);
      const paths = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`sessions/${sid}/${k}`, v]));
      await write(paths(u));
      const what = [s.day, s.type].filter(Boolean).join(' · ') || 'attività';
      toast(u.done ? `Fatta: ${what}` : `Da fare: ${what}`, u.done ? 'ok' : '', {
        label: 'Annulla',
        run: () => write(paths(back)),
      });
      return;
    }
    case 'skip': {   // salta (o ripristina) e chiude i dettagli
      saveNotes.flush();
      if (state.ui.openSession === sid) state.ui.openSession = null;
      await skipSession(sid, p?.sessions?.[sid], write);
      renderPlan();
      return;
    }
    case 'move':
      saveNotes.flush();
      moveSessionDay(state.route.planId, sid);
      return;
    case 'timer':
      saveNotes.flush();
      openTimer(state.route.planId, sid);
      return;
    case 'pin': {
      if (menu) menu.hidden = true;
      const pinned = !p.pinnedAt;
      await state.store.updatePlans(pinUpdates(state.plans, state.route.planId, pinned));
      toast(pinned ? 'Fissato in cima: la Prossima attività in home viene da questo piano' : 'Non è più fissato in cima', 'ok');
      return;
    }
    case 'share':
      if (menu) menu.hidden = true;
      await sharePlan(state.route.planId);
      return;
    case 'recommended':
      await chooseRecommended((id) => { location.hash = '#/piano/' + encodeURIComponent(id); });
      return;
    case 'next-plan':
      await createNextPlan(p);
      return;
    case 'repeat-week': {   // copia la settimana subito dopo (senza progressi), le successive scalano; con Annulla
      const w = parseInt(btn.dataset.week, 10);
      const r = repeatWeekUpdates(p, w);
      if (r.error) { toast(r.error, 'error'); return; }
      await write(r.updates);
      toast(`Settimana ${w} ripetuta: la rifai come settimana ${r.newWeek}`, 'ok', { label: 'Annulla', run: () => write(r.undo) });
      return;
    }
    case 'done-close': {   // "Fatta" dentro i dettagli: salva note/data, segna fatta, chiude e torna all'elenco
      const s = p?.sessions?.[sid];
      if (!s || s.done) return;
      saveNotes.flush();
      const li = btn.closest('.session');
      const dateIn = li?.querySelector('input[data-field="date"]')?.value || '';
      const before = { ...s, date: dateIn || s.date };
      const u = toggleDoneUpdates(before);
      if (dateIn && dateIn !== s.date) u.date = dateIn;
      const back = undoUpdates(s, u);
      const paths = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`sessions/${sid}/${k}`, v]));
      state.ui.openSession = null;
      await write(paths(u));
      renderPlan();
      $(`#view-plan .session[data-sid="${CSS.escape(sid)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const what = [s.day, s.type].filter(Boolean).join(' · ') || 'attività';
      toast(`Fatta: ${what}`, 'ok', { label: 'Annulla', run: () => write(paths(back)) });
      return;
    }
    case 'done-next':   // "Fatta" sulla prossima attività: poi fatica e note
      btn.disabled = true;
      await completeSession(sid, p?.sessions?.[sid], write);
      return;
    case 'fatigue': {
      const s = p?.sessions?.[sid];
      const v = +btn.dataset.val;
      await write({ [`sessions/${sid}/fatigue`]: s?.fatigue === v ? null : v });
      return;
    }
    case 'edit-toggle':
      if (menu) menu.hidden = true;
      saveNotes.flush();
      state.ui.edit = !state.ui.edit;
      state.ui.openSession = null;
      renderPlan();
      return;
    case 'add-session': {
      const week = parseInt(btn.dataset.week, 10) || 1;
      const last = sortedList(p.sessions).filter(x => x.week === week).pop();
      const v = await sessionForm({ initial: { week, type: last?.type || '' }, types: typeSuggestions(p) });
      if (!v) return;
      if (!state.ui.edit) state.ui.edit = true;
      await write(addSessionUpdates(p, v));
      return;
    }
    case 'edit-session': {
      const s = p?.sessions?.[sid];
      if (!s) return;
      const v = await sessionForm({ title: 'Modifica attività', ok: 'Salva', initial: s, types: typeSuggestions(p) });
      if (v) await write(editSessionUpdates(sid, v));
      return;
    }
    case 'move': {
      const u = moveSessionUpdates(p, sid, +btn.dataset.dir);
      if (Object.keys(u).length) await write(u);
      return;
    }
    case 'del-session': {
      const s = p?.sessions?.[sid];
      if (!s) return;
      if (s.done || s.notes || s.workout) {
        const ok = await askConfirm({ title: 'Eliminare l’attività?', message: `${s.day || ''} ${s.type ? '· ' + s.type : ''}${s.done ? ' — è già segnata come fatta.' : ''}`.trim(), ok: 'Elimina', danger: true });
        if (!ok) return;
      }
      await write(deleteSessionUpdates(sid));
      return;
    }
    case 'dup-week': {
      const w = parseInt(btn.dataset.week, 10);
      await write(duplicateWeekUpdates(p, w));
      toast(`Settimana ${w} copiata come settimana ${nextWeekNumber(p)}`, 'ok');
      return;
    }
    case 'del-week': {
      const w = parseInt(btn.dataset.week, 10);
      const n = sortedList(p.sessions).filter(x => x.week === w).length;
      const ok = await askConfirm({ title: `Eliminare la settimana ${w}?`, message: `Spariscono le sue ${n} attività, con i progressi segnati.`, ok: 'Elimina', danger: true });
      if (ok) await write(deleteWeekUpdates(p, w));
      return;
    }
    case 'add-info': {
      const v = await infoForm();
      if (v) await write(addItemUpdates(p, 'info', v));
      return;
    }
    case 'edit-info': {
      const it = p.info?.[btn.dataset.id];
      const v = it && await infoForm({ title: 'Modifica promemoria', ok: 'Salva', initial: it });
      if (v) await write(editItemUpdates('info', btn.dataset.id, v));
      return;
    }
    case 'del-info':
      await write(deleteItemUpdates('info', btn.dataset.id));
      return;
    case 'add-ex': {
      const v = await exerciseForm();
      if (v) await write(addItemUpdates(p, 'exercises', v));
      return;
    }
    case 'edit-ex': {
      const it = p.exercises?.[btn.dataset.id];
      const v = it && await exerciseForm({ title: 'Modifica esercizio', ok: 'Salva', initial: it });
      if (v) await write(editItemUpdates('exercises', btn.dataset.id, v));
      return;
    }
    case 'del-ex':
      await write(deleteItemUpdates('exercises', btn.dataset.id));
      return;
    case 'duplicate': {
      menu.hidden = true;
      const t = await askText({ title: 'Duplica piano', label: 'Nome della copia', value: `${p.title} (copia)`, ok: 'Duplica' });
      if (!t) return;
      try {
        const id = await state.store.createPlan(duplicatePlanRecord(p, t));
        toast('Piano duplicato, progressi azzerati', 'ok');
        location.hash = '#/piano/' + encodeURIComponent(id);
      } catch (err) { toast('Duplicazione non riuscita: ' + (err.message || err), 'error'); }
      return;
    }
    case 'rename': {
      if (menu) menu.hidden = true;
      const t = await askText({ title: 'Rinomina piano', label: 'Nome', value: p.title });
      if (t) await write({ title: t });
      return;
    }
    case 'export':
      menu.hidden = true;
      download(exportFileName(p.title), planToCsv(p));
      return;
    case 'reset': {
      menu.hidden = true;
      const keep = await openCustom((body, done) => {
        body.innerHTML = `
          <h2 class="sheet-title">Azzerare i progressi?</h2>
          <p class="sheet-msg">Tutte le attività tornano "da fare", senza data né fatica. Le attività del piano restano.</p>
          <label class="check-line"><input type="checkbox" checked> Tieni le note</label>
          <div class="sheet-actions"><button class="btn ghost" type="button" data-x="no">Annulla</button><button class="btn primary danger" type="button" data-x="yes">Azzera</button></div>`;
        body.querySelector('[data-x="no"]').onclick = () => done(undefined);
        body.querySelector('[data-x="yes"]').onclick = () => done(body.querySelector('input').checked);
      });
      if (keep === undefined) return;
      await write(resetUpdates(p, keep));
      toast('Progressi azzerati');
      return;
    }
    case 'delete': {
      menu.hidden = true;
      const ok = await askConfirm({ title: `Eliminare "${p.title}"?`, message: 'Il piano e tutti i progressi segnati spariscono. Se vuoi tenerne una copia, prima usa "Esporta .csv".', ok: 'Elimina', danger: true });
      if (!ok) return;
      const id = state.route.planId;
      goHome();
      await state.store.deletePlan(id).catch(err => toast('Eliminazione non riuscita: ' + err.message, 'error'));
      return;
    }
  }
}

function onChange(e) {
  const t = e.target;
  if (t.dataset.field === 'date') {
    const v = t.value;
    write({ [`sessions/${t.dataset.sid}/date`]: v || null });
  }
  if (t.dataset.field === 'shoe') write({ [`sessions/${t.dataset.sid}/shoe`]: t.value || null });
  if (t.dataset.field === 'distance' || t.dataset.field === 'duration') {
    const km = t.dataset.field === 'distance';
    const v = km ? parseDistance(t.value) : parseDuration(t.value);
    if (Number.isNaN(v)) {
      toast(km ? 'Km: scrivi un numero, es. 4,2' : 'Durata: minuti, es. 40 oppure 1:05', 'error');
      t.focus();
      return;
    }
    write({ [`sessions/${t.dataset.sid}/${t.dataset.field}`]: v });
  }
}

function onInput(e) {
  const t = e.target;
  if (t.dataset.field === 'notes') saveNotes(t.dataset.sid, t.value);
}

/** Prima di lasciare la vista: salva subito le note ancora in attesa. */
export function flushPending() {
  saveNotes.flush();
}
