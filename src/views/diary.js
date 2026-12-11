// diary.js — Diario: tutte le attività fatte di tutti i piani, dalla più recente, divise per mese.
// Ricerca libera, "Filtra" (tipo, piano, periodo, giorno, fatica, km, con note), "Note" mostra/nasconde le note
// (vista compatta). Toccando una voce si apre l’attività nel suo piano. "Esporta" scarica le attività mostrate.
import { state } from '../utils/state.js';
import { $, esc, icon, toast, download } from '../utils/dom.js';
import {
  sortDiary, DIARY_SORTS, monthGrid, entriesByDay, monthTotals, shiftMonth, monthLabel, todayIso, diaryDay as dayParts,
  diaryEntries, filterDiary, groupDiaryByMonth, diaryDay, typeTone, paceSec, formatPace, fatigueLabel, diaryToCsv, diaryFileName,
  emptyDiaryFilter, applyDiaryFilter, diaryTypes, diaryPlans, diaryFilterChips, removeDiaryFilter, FATIGUE_BANDS, PERIODS, WEEKDAYS,
} from '../logic/planStats.js';
import { formatDistance, formatDuration, parseDistance } from '../logic/csvPlan.js';
import { yearTotals, monthRecap, diaryShoes } from '../logic/planStats.js';
import { openCustom } from '../ui/dialogs.js';
import { addExtraSession, editExtraSession } from '../ui/extraSession.js';

const NOTES_KEY = 'run-tracker:diary-notes';
let goHome = () => {}, openSession = () => {};
let query = '', filter = emptyDiaryFilter(), sort = 'recent';
let calMonth = todayIso().slice(0, 7), selDay = null;   // mese del calendario, giorno scelto (filtra l'elenco)
let showNotes = (() => { try { return localStorage.getItem(NOTES_KEY) !== '0'; } catch { return true; } })();

export function initDiary(nav) {
  goHome = nav.goHome;
  openSession = nav.openSession;
  const view = $('#view-diary');
  view.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'home') goHome();
    if (act === 'notes') {
      showNotes = !showNotes;
      try { localStorage.setItem(NOTES_KEY, showNotes ? '1' : '0'); } catch { /* ok */ }
      refresh();
    }
    if (act === 'filter') openFilter();
    if (act === 'sort') openSort();
    if (act === 'unsort') { sort = 'recent'; refresh(); }
    if (act === 'unfilter') { filter = removeDiaryFilter(filter, b.dataset.key); refresh(); }
    if (act === 'clear') { query = ''; filter = emptyDiaryFilter(); sort = 'recent'; selDay = null; renderDiary(); }
    if (act === 'cal-prev' || act === 'cal-next') { calMonth = shiftMonth(calMonth, act === 'cal-prev' ? -1 : 1); renderCal(); }
    if (act === 'day') { selDay = selDay === b.dataset.day ? null : b.dataset.day; refresh(); }
    if (act === 'unday') { selDay = null; refresh(); }
    if (act === 'export') exportCsv();
    if (act === 'recap-close') { try { localStorage.setItem(RECAP_KEY, b.dataset.ym); } catch { /* ok */ } $('#diary-recap')?.remove(); }
    if (act === 'recap-cal') { calMonth = b.dataset.ym; selDay = null; refresh(); $('#diary-cal')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    if (act === 'add') addExtraSession();
    if (act === 'entry') { if (b.dataset.extra) editExtraSession(b.dataset.plan, b.dataset.sid); else openSession(b.dataset.plan, b.dataset.sid); }
  });
  view.addEventListener('input', (e) => {
    if (e.target.id !== 'diary-q') return;
    query = e.target.value;
    refresh();
  });
}

/** Riga dei totali dell'anno (solo se nell'anno c'è almeno un’attività fatta). */
function yearCard(t) {
  if (!t.sessions) return '';
  const hours = t.min >= 600 ? `${Math.round(t.min / 60)} h` : formatDuration(t.min);
  const items = [
    [t.sessions, t.sessions === 1 ? 'attività' : 'attività'],
    t.km ? [formatDistance(t.km), 'km'] : null,
    t.min ? [hours, 'di allenamento'] : null,
  ].filter(Boolean);
  return `
      <section class="year-card" aria-label="Totali del ${t.year}">
        <span class="year-label">Nel ${t.year}</span>
        <div class="year-items">${items.map(([v, l]) => `<span class="year-item"><strong>${esc(v)}</strong> ${esc(l)}</span>`).join('')}</div>
      </section>`;
}

const RECAP_KEY = 'run-tracker:recap-closed';

/** Riepilogo del mese appena finito: solo nei primi 7 giorni del mese, finché non lo chiudi. */
function recapCard(entries, today = todayIso()) {
  if (+today.slice(8, 10) > 7) return '';
  const r = monthRecap(entries, today);
  if (!r) return '';
  try { if (localStorage.getItem(RECAP_KEY) === r.ym) return ''; } catch { /* ok */ }
  const hours = (m) => (m >= 600 ? `${Math.round(m / 60)} h` : formatDuration(m));
  const items = [
    [r.sessions, 'attività'],
    r.km ? [formatDistance(r.km), 'km'] : null,
    r.min ? [hours(r.min), 'di allenamento'] : null,
    [r.days, r.days === 1 ? 'giorno' : 'giorni'],
  ].filter(Boolean);
  const prev = r.prevLabel.split(' ')[0].toLowerCase();
  const cmp = r.compare
    ? `<p class="recap-cmp ${r.compare.pct >= 0 ? 'up' : 'down'}">${r.compare.pct >= 0 ? '▲' : '▼'} ${r.compare.pct > 0 ? '+' : ''}${r.compare.pct}% ${r.compare.what === 'km' ? 'km' : 'attività'} rispetto a ${esc(prev)}</p>` : '';
  const dd = (iso) => { const p = dayParts(iso); return p ? `${p.wd} ${p.d}` : ''; };
  const best = [
    r.longestRun ? `Corsa più lunga: <strong>${formatDistance(r.longestRun.distance)} km</strong> (${dd(r.longestRun.date)})` : '',
    r.longestTime ? `Attività più lunga: <strong>${formatDuration(r.longestTime.duration)}</strong> (${dd(r.longestTime.date)})` : '',
  ].filter(Boolean);
  return `
    <section class="recap-card" id="diary-recap" aria-label="Riepilogo di ${esc(r.label)}">
      <div class="card-head">
        <span class="year-label">🏅 Il tuo ${esc(r.label.toLowerCase())}</span>
        <button class="icon-btn small" type="button" data-act="recap-close" data-ym="${r.ym}" aria-label="Chiudi il riepilogo">${icon('x')}</button>
      </div>
      <div class="year-items">${items.map(([v, l]) => `<span class="year-item"><strong>${esc(v)}</strong> ${esc(l)}</span>`).join('')}</div>
      ${cmp}
      ${best.length ? `<p class="recap-best">${best.join('<br>')}</p>` : ''}
      <button class="link-btn recap-cal" type="button" data-act="recap-cal" data-ym="${r.ym}">${icon('calendar')} Vedi nel calendario</button>
    </section>`;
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
      <button class="btn ghost diary-export" type="button" data-act="add" aria-label="Aggiungi un’attività fuori piano" title="Aggiungi un’attività fuori piano">${icon('plus')}<span>Aggiungi</span></button>
      ${all.length ? `<button class="btn ghost diary-export diary-export-2" type="button" data-act="export" aria-label="Esporta il diario in .csv" title="Esporta .csv">${icon('download')}<span>Esporta</span></button>` : ''}
    </header>
    ${all.length ? `${recapCard(all)}${yearCard(yearTotals(state.plans))}
    <div id="diary-cal"></div>
    <label class="diary-search">${icon('search')}
      <input id="diary-q" type="search" placeholder="Cerca, es. ginocchio" value="${esc(query)}" autocomplete="off" enterkeyhint="search" aria-label="Cerca nel diario">
    </label>
    <div id="diary-tools"></div>` : ''}
    <div id="diary-list"></div>`;
  refresh();
}

function refresh() { renderCal(); renderTools(); renderList(); }

/** Attività dopo ricerca + filtri (quelle che colorano il calendario). */
function filtered() {
  return applyDiaryFilter(filterDiary(diaryEntries(state.plans), query), filter);
}
/** Attività dell'elenco: in più, il giorno scelto nel calendario. */
function shown() {
  const list = filtered();
  return selDay ? list.filter(e => e.date === selDay) : list;
}

const WD_LETTERS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

/** Calendario del mese in cima: giorni allenati colorati per tipo; tocco = solo quel giorno nell'elenco. */
function renderCal() {
  const box = $('#diary-cal');
  if (!box) return;
  const all = diaryEntries(state.plans);
  const list = filtered();
  const byDay = entriesByDay(list);
  const today = todayIso();
  const months = all.filter(e => e.date).map(e => e.date.slice(0, 7));
  const minM = months.length ? months.reduce((a, b) => (a < b ? a : b)) : today.slice(0, 7);
  const maxM = [today.slice(0, 7), ...months].reduce((a, b) => (a > b ? a : b));
  if (calMonth < minM) calMonth = minM;
  if (calMonth > maxM) calMonth = maxM;
  const t = monthTotals(list, calMonth);
  const sum = t.sessions
    ? [`<strong>${t.sessions}</strong> ${t.sessions === 1 ? 'attività' : 'attività'}`, `<strong>${t.days}</strong> ${t.days === 1 ? 'giorno' : 'giorni'}`,
      t.km ? `<strong>${formatDistance(t.km)}</strong> km` : '', t.min ? `<strong>${esc(formatDuration(t.min))}</strong>` : ''].filter(Boolean).join('<span class="dot">·</span>')
    : '<span class="mute">Nessuna attività in questo mese</span>';
  box.innerHTML = `
    <section class="cal" aria-label="Calendario">
      <div class="cal-head">
        <button class="icon-btn" type="button" data-act="cal-prev" aria-label="Mese precedente"${calMonth <= minM ? ' disabled' : ''}>${icon('back')}</button>
        <h2 class="cal-title" aria-live="polite">${esc(monthLabel(calMonth))}</h2>
        <button class="icon-btn cal-next" type="button" data-act="cal-next" aria-label="Mese successivo"${calMonth >= maxM ? ' disabled' : ''}>${icon('chevron')}</button>
      </div>
      <div class="cal-grid">
        ${WD_LETTERS.map(l => `<span class="cal-wd" aria-hidden="true">${l}</span>`).join('')}
        ${monthGrid(calMonth).flat().map(c => {
          const es = byDay.get(c.iso) || [];
          const tones = [...new Set(es.map(e => typeTone(e.type)))].slice(0, 3);
          const p = dayParts(c.iso);
          const label = `${p.d} ${p.mon}${es.length ? `: ${es.map(e => e.type || 'attività').join(', ')}` : ''}`;
          return `<button type="button" class="cal-day${c.inMonth ? '' : ' out'}${es.length ? ` has tone-${tones[0]}` : ''}${c.iso === selDay ? ' sel' : ''}${c.iso === today ? ' today' : ''}"
            data-act="day" data-day="${c.iso}"${es.length ? ` aria-pressed="${c.iso === selDay}"` : ' disabled'} aria-label="${esc(label)}">
            <span class="cal-n">${c.d}</span>${es.length ? `<span class="cal-dots">${tones.map(tn => `<i class="tone-${tn}"></i>`).join('')}</span>` : ''}</button>`;
        }).join('')}
      </div>
      <p class="cal-sum">${sum}</p>
    </section>`;
}
const sortInfo = () => DIARY_SORTS.find(s => s.id === sort) || DIARY_SORTS[0];

/** Riga Filtra / Note / conteggio + filtri attivi rimovibili (non tocca il campo di ricerca, che resta a fuoco). */
function renderTools() {
  const box = $('#diary-tools');
  if (!box) return;
  const all = diaryEntries(state.plans);
  const chips = diaryFilterChips(filter, all);
  const n = shown().length;
  box.innerHTML = `
    <div class="diary-tools">
      <button class="chip diary-chip${chips.length ? ' on' : ''}" type="button" data-act="filter" aria-haspopup="dialog">
        ${icon('filter')} Filtra${chips.length ? ` <span class="badge">${chips.length}</span>` : ''}</button>
      <button class="chip diary-chip${sort !== 'recent' ? ' on' : ''}" type="button" data-act="sort" aria-haspopup="dialog"
        aria-label="Ordina: ${esc(sortInfo().label)}">${icon('sort')} Ordina</button>
      <button class="chip diary-chip${showNotes ? ' on' : ''}" type="button" data-act="notes" aria-pressed="${showNotes}"
        title="${showNotes ? 'Nascondi le note' : 'Mostra le note'}">${icon('note')} Note</button>
      <span class="diary-found mute" aria-live="polite">${n === all.length ? '' : `${n} di ${all.length}`}</span>
    </div>
    ${chips.length || sort !== 'recent' || selDay ? `<div class="diary-active" aria-label="Ordine e filtri attivi">
      ${selDay ? (() => { const p = dayParts(selDay); return `<button class="f-chip f-day" type="button" data-act="unday" aria-label="Mostra tutti i giorni">${icon('calendar')} ${p.wd} ${p.d} ${p.mon} ${icon('x')}</button>`; })() : ''}
      ${sort !== 'recent' ? `<button class="f-chip f-sort" type="button" data-act="unsort" aria-label="Torna all'ordine per data">${icon('sort')} ${esc(sortInfo().label)} ${icon('x')}</button>` : ''}
      ${chips.map(c => `<button class="f-chip" type="button" data-act="unfilter" data-key="${esc(c.key)}" aria-label="Togli il filtro ${esc(c.label)}">${esc(c.label)} ${icon('x')}</button>`).join('')}
      ${chips.length ? '<button class="link-btn f-clear" type="button" data-act="clear">Azzera</button>' : ''}
    </div>` : ''}`;
}

function exportCsv() {
  const list = shown();
  if (!list.length) { toast('Nessuna attività da esportare', 'error'); return; }
  download(diaryFileName(), diaryToCsv(list));
  const filtered = list.length < diaryEntries(state.plans).length;
  toast(`Diario esportato: ${list.length} ${list.length === 1 ? 'attività' : 'attività'}${filtered ? ' (quelle filtrate)' : ''}`, 'ok');
}

function renderList() {
  const box = $('#diary-list');
  if (!box) return;
  const all = diaryEntries(state.plans);
  if (!state.plansLoaded) { box.innerHTML = '<p class="empty mute">Carico…</p>'; return; }
  if (!all.length) {
    box.innerHTML = `<div class="empty-state"><p><strong>Il diario è vuoto.</strong></p>
      <p class="mute">Ogni attività che segni come fatta finisce qui, con data, km, tempo, fatica e note.</p>
      <p><button class="btn ghost" type="button" data-act="add">${icon('plus')} Aggiungi un’attività fuori piano</button></p></div>`;
    return;
  }
  const list = shown();
  if (!list.length) {
    box.innerHTML = `<div class="empty-state"><p><strong>Nessuna attività trovata.</strong></p>
      <p><button class="link-btn" type="button" data-act="clear">Azzera ricerca e filtri</button></p></div>`;
    return;
  }
  box.classList.toggle('compact', !showNotes);
  box.classList.toggle('flat', sort !== 'recent' && sort !== 'oldest');
  if (sort !== 'recent' && sort !== 'oldest') {   // per km, durata…: lista unica con la data completa
    box.innerHTML = `<ol class="diary-entries">${sortDiary(list, sort).map(entryHtml).join('')}</ol>`;
    return;
  }
  box.innerHTML = groupDiaryByMonth(sortDiary(list, sort)).map(g => `
      <section class="diary-month">
        <h2 class="diary-month-title">${esc(g.label)}</h2>
        <ol class="diary-entries">${g.items.map(entryHtml).join('')}</ol>
      </section>`).join('');
}

function entryHtml(e) {
  const day = diaryDay(e.date);
  const meta = [];   // [chiave, html]
  const hl = { km: 'km', time: 'time', pace: 'pace', fatigue: 'fat', easy: 'fat' }[sort];   // il valore usato per ordinare, in evidenza
  if (e.distance != null) meta.push(['km', `${formatDistance(e.distance)} km`]);
  if (e.duration != null) meta.push(['time', esc(formatDuration(e.duration))]);
  const pc = paceSec(e.distance, e.duration);
  if (pc != null) meta.push(['pace', `${formatPace(pc)} /km`]);
  if (e.fatigue != null) meta.push(['fat', `${icon('flame')} ${e.fatigue}/10 · ${esc(fatigueLabel(e.fatigue))}`]);
  if (e.shoeName) meta.push(['shoe', `${icon('shoe')} ${esc(e.shoeName)}`]);
  const hasNote = !!e.notes;
  return `
    <li class="d-entry tone-${typeTone(e.type)}">
      <button class="d-link" type="button" data-act="entry" data-plan="${esc(e.planId)}" data-sid="${esc(e.sid)}"${e.extra ? ' data-extra="1"' : ''}>
        <span class="d-date">${day ? `<span class="d-wd">${day.wd}</span><strong>${day.d}</strong>${sort !== 'recent' && sort !== 'oldest' ? `<span class="d-mon">${day.mon}${day.y !== new Date().getFullYear() ? ` ’${String(day.y).slice(2)}` : ''}</span>` : ''}` : '<span class="d-wd">—</span>'}</span>
        <span class="d-body">
          <span class="d-top"><strong>${esc(e.type || e.day || 'Attività')}</strong>${hasNote && !showNotes ? `<span class="d-has-note" title="Ha una nota">${icon('note')}<span class="sr-only">ha una nota</span></span>` : ''}</span>
          <span class="d-plan">${e.extra ? `<span class="extra-tag">Fuori piano</span>${e.day ? ' · ' + esc(e.day) : ''}` : `${esc(e.planTitle)} · Sett. ${esc(e.week)}${e.day ? ' · ' + esc(e.day) : ''}`}</span>
          ${meta.length ? `<span class="d-meta">${meta.map(([k, m]) => `<span class="nowrap${k === hl ? ' hl' : ''}">${m}</span>`).join('<span class="dot">·</span>')}</span>` : ''}
          ${hasNote && showNotes ? `<span class="d-notes">${esc(e.notes)}</span>` : ''}
        </span>
        ${icon('chevron', 'd-go')}
      </button>
    </li>`;
}

// ── foglio "Filtra" ────────────────────────────────────────────

function openFilter() {
  const base = filterDiary(diaryEntries(state.plans), query);
  const all = diaryEntries(state.plans);
  const types = diaryTypes(all), plans = diaryPlans(all), shoes = diaryShoes(all);
  let d = structuredClone(filter);
  if (!d.shoes) d.shoes = [];
  const chip = (group, value, label, on) =>
    `<button class="chip${on ? ' on' : ''}" type="button" data-g="${group}" data-v="${esc(value)}" aria-pressed="${on}">${label}</button>`;
  const kmVal = (n) => (n == null ? '' : String(n).replace('.', ','));
  const okLabel = (n) => (n ? `Mostra ${n} ${n === 1 ? 'attività' : 'attività'}` : 'Nessuna attività');

  return openCustom((body, done) => {
    const draw = () => {
      const n = applyDiaryFilter(base, d).length;
      body.innerHTML = `
        <h2 class="sheet-title">Filtra il diario</h2>
        <div class="f-sheet">
          <fieldset class="field"><legend class="field-label">Tipo di attività</legend>
            <div class="f-chips">${types.map(t => chip('types', t.type, `${esc(t.type)} <span class="f-n">${t.count}</span>`, d.types.includes(t.type))).join('')}</div>
          </fieldset>
          ${plans.length > 1 ? `<fieldset class="field"><legend class="field-label">Piano</legend>
            <div class="f-chips">${plans.map(p => chip('plans', p.id, `${esc(p.title)} <span class="f-n">${p.count}</span>`, d.plans.includes(p.id))).join('')}</div>
          </fieldset>` : ''}
          ${shoes.length ? `<fieldset class="field"><legend class="field-label">Scarpe</legend>
            <div class="f-chips">${shoes.map(x => chip('shoes', x.id, `${icon('shoe')} ${esc(x.name)} <span class="f-n">${x.count}</span>`, d.shoes.includes(x.id))).join('')}</div>
          </fieldset>` : ''}
          <fieldset class="field"><legend class="field-label">Data dell'attività</legend>
            <div class="f-chips">${PERIODS.map(p => chip('period', p.id, esc(p.label), d.period === p.id)).join('')}</div>
            ${d.period === 'custom' ? `<div class="field-row f-dates">
              <label class="field"><span class="field-label f-sub">Dal</span><input type="date" data-in="from" value="${esc(d.from)}"></label>
              <label class="field"><span class="field-label f-sub">Al</span><input type="date" data-in="to" value="${esc(d.to)}"></label>
            </div>` : ''}
          </fieldset>
          <fieldset class="field"><legend class="field-label">Giorno della settimana</legend>
            <div class="f-chips f-week">${WEEKDAYS.map(w => chip('weekdays', w, w[0].toUpperCase() + w.slice(1), d.weekdays.includes(w))).join('')}</div>
          </fieldset>
          <fieldset class="field"><legend class="field-label">Fatica</legend>
            <div class="f-chips">${FATIGUE_BANDS.map(b => chip('fatigue', b.id, `${esc(b.label)} <span class="f-n">${b.range.join('-')}</span>`, d.fatigue.includes(b.id))).join('')}</div>
          </fieldset>
          <fieldset class="field"><legend class="field-label">Distanza (km)</legend>
            <div class="field-row">
              <label class="field"><span class="field-label f-sub">Da</span><input inputmode="decimal" data-in="kmMin" placeholder="es. 3" value="${kmVal(d.kmMin)}"></label>
              <label class="field"><span class="field-label f-sub">A</span><input inputmode="decimal" data-in="kmMax" placeholder="es. 10" value="${kmVal(d.kmMax)}"></label>
            </div>
          </fieldset>
          <label class="check-line"><input type="checkbox" data-in="onlyNotes"${d.onlyNotes ? ' checked' : ''}> Solo attività con note</label>
        </div>
        <div class="sheet-actions f-actions">
          <button class="btn ghost" type="button" data-x="reset">Azzera</button>
          <button class="btn primary" type="button" data-x="ok"${n ? '' : ' disabled'}>${okLabel(n)}</button>
        </div>`;
    };
    const refreshCount = () => {
      const n = applyDiaryFilter(base, d).length;
      const ok = body.querySelector('[data-x="ok"]');
      ok.disabled = !n;
      ok.textContent = okLabel(n);
    };
    body.addEventListener('click', (e) => {
      const c = e.target.closest('[data-g]');
      if (c) {
        const { g, v } = c.dataset;
        if (g === 'period') { d.period = v; if (v !== 'custom') { d.from = ''; d.to = ''; } }
        else d[g] = d[g].includes(v) ? d[g].filter(x => x !== v) : [...d[g], v];
        if (g === 'period') { draw(); body.querySelector(`[data-g="period"][data-v="${CSS.escape(v)}"]`)?.focus({ preventScroll: true }); return; }
        c.classList.toggle('on', d[g].includes(v));
        c.setAttribute('aria-pressed', d[g].includes(v));
        refreshCount();
        return;
      }
      const x = e.target.closest('[data-x]');
      if (x?.dataset.x === 'reset') { d = emptyDiaryFilter(); draw(); }
      if (x?.dataset.x === 'ok') done(d);
    });
    body.addEventListener('input', (e) => {
      const k = e.target.dataset.in;
      if (!k) return;
      if (k === 'onlyNotes') d.onlyNotes = e.target.checked;
      else if (k === 'from' || k === 'to') d[k] = e.target.value;
      else { const v = parseDistance(e.target.value); d[k] = Number.isFinite(v) ? v : null; }
      refreshCount();
    });
    draw();
  }).then((res) => {
    if (!res || typeof res !== 'object') return;
    if (res.kmMin != null && res.kmMax != null && res.kmMin > res.kmMax) [res.kmMin, res.kmMax] = [res.kmMax, res.kmMin];
    if (res.period === 'custom' && res.from && res.to && res.from > res.to) [res.from, res.to] = [res.to, res.from];
    if (res.period === 'custom' && !res.from && !res.to) res.period = 'all';
    filter = res;
    refresh();
  });
}

// ── foglio "Ordina" ────────────────────────────────────────────

function openSort() {
  return openCustom((body, done) => {
    body.innerHTML = `
      <h2 class="sheet-title">Ordina il diario</h2>
      <div class="sort-list" role="radiogroup" aria-label="Ordine">
        ${DIARY_SORTS.map(s => `<button class="sort-opt${s.id === sort ? ' on' : ''}" type="button" role="radio" aria-checked="${s.id === sort}" data-sort="${s.id}"${s.id === sort ? ' autofocus' : ''}>
          <span>${esc(s.label)}</span>${s.id === sort ? icon('check') : ''}</button>`).join('')}
      </div>`;
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-sort]'); if (b) done(b.dataset.sort); });
  }).then((id) => {
    if (typeof id !== 'string' || id === sort) return;
    sort = id;
    refresh();
    window.scrollTo({ top: 0 });
  });
}
