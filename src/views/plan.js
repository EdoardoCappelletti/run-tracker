// plan.js — vista di un piano: riepilogo, sedute per settimana (fatto, data, fatica, note), esercizi, andamento.
import { state } from '../utils/state.js';
import { $, $$, esc, icon, toast, download, debounce } from '../utils/dom.js';
import { sortedList, planToCsv, exportFileName, formatDateIt } from '../logic/csvPlan.js';
import {
  progress, groupByWeek, nextSession, currentWeek, avgFatigue, fatigueSeries,
  typeTone, isOptional, toggleDoneUpdates, resetUpdates, relativeDay, todayIso,
} from '../logic/planStats.js';
import { askConfirm, askText, openCustom } from '../ui/dialogs.js';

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

  const hasEx = sortedList(p.exercises).length > 0;
  if (state.ui.tab === 'exercises' && !hasEx) state.ui.tab = 'sessions';
  document.title = `${p.title} · Run Tracker`;

  root.innerHTML = `
    <header class="plan-head">
      <button class="icon-btn" data-act="home" aria-label="Torna ai piani">${icon('back')}</button>
      <h1 class="plan-title" data-act="rename" title="Rinomina">${esc(p.title)}</h1>
      <div class="menu-wrap">
        <button class="icon-btn" data-act="menu" aria-label="Altre azioni" aria-haspopup="true">${icon('more')}</button>
        <div class="menu" id="plan-menu" hidden>
          <button data-act="rename">${icon('edit')} Rinomina</button>
          <button data-act="export">${icon('download')} Esporta .csv</button>
          <button data-act="reset">${icon('reset')} Azzera progressi</button>
          <button data-act="delete" class="danger">${icon('trash')} Elimina piano</button>
        </div>
      </div>
    </header>
    <section id="plan-summary"></section>
    ${infoBlock(p)}
    <nav class="tabs" role="tablist">
      ${tabBtn('sessions', 'Sedute')}
      ${hasEx ? tabBtn('exercises', 'Esercizi') : ''}
      ${tabBtn('trend', 'Andamento')}
    </nav>
    <section id="plan-tab">${tabBody(p)}</section>`;
  renderSummary(p);
  bindChartTips();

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
        <span class="stat-label">Sedute fatte</span>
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
    ${next ? `
    <div class="next-card tone-${typeTone(next.type)}">
      <div class="next-text">
        <span class="next-label">Prossima seduta · Sett. ${esc(next.week)} · ${esc(next.day)}</span>
        <strong>${esc(next.type)}</strong>
        <span>${esc(next.workout)}</span>
      </div>
      <button class="btn primary" data-act="toggle" data-sid="${esc(next.id)}">${icon('check')} Fatta</button>
    </div>` : `
    <div class="next-card finished"><div class="next-text"><strong>Piano completato!</strong><span>Tutte le sedute sono segnate come fatte.</span></div></div>`}`;
}

function infoBlock(p) {
  const info = sortedList(p.info);
  if (!info.length) return '';
  return `<section class="info-grid">${info.map(i => `
    <div class="info-card"><span class="info-label">${icon('info')} ${esc(i.label)}</span><p>${esc(i.value)}</p></div>`).join('')}</section>`;
}

function sessionsBlock(p) {
  const f = state.ui.filter;
  const cw = currentWeek(p);
  const weeks = groupByWeek(p);
  const filterBtn = (id, label) => `<button class="chip${f === id ? ' on' : ''}" data-act="filter" data-filter="${id}">${label}</button>`;
  const html = weeks.map(w => {
    const list = w.sessions.filter(s => f === 'all' || (f === 'done' ? s.done : !s.done));
    if (!list.length) return '';
    const pct = Math.round((w.done / w.total) * 100);
    return `
      <section class="week${w.week === cw ? ' current' : ''}${w.done === w.total ? ' complete' : ''}">
        <header class="week-head">
          <h2>Settimana ${esc(w.week)}${w.week === cw ? ' <span class="now-tag">in corso</span>' : ''}</h2>
          <span class="week-count">${w.done}/${w.total}</span>
          <div class="bar thin"><span style="width:${pct}%"></span></div>
        </header>
        <ol class="sessions">${list.map(sessionCard).join('')}</ol>
      </section>`;
  }).join('');
  return `
    <div class="filter-row">${filterBtn('all', 'Tutte')}${filterBtn('todo', 'Da fare')}${filterBtn('done', 'Fatte')}</div>
    ${html || `<p class="empty mute">${f === 'done' ? 'Nessuna seduta fatta ancora.' : 'Niente da fare: piano completato.'}</p>`}`;
}

function sessionCard(s) {
  const open = state.ui.openSession === s.id;
  const meta = [];
  if (s.date) meta.push(`${icon('calendar')} ${esc(relativeDay(s.date))}`);
  if (Number.isFinite(s.fatigue)) meta.push(`${icon('flame')} ${esc(s.fatigue)}/10`);
  if (s.notes && !open) meta.push(`<span class="note-snip">${esc(s.notes)}</span>`);
  return `
    <li class="session tone-${typeTone(s.type)}${s.done ? ' done' : ''}${open ? ' open' : ''}${isOptional(s) ? ' optional' : ''}" data-sid="${esc(s.id)}">
      <div class="session-row">
        <button class="check" data-act="toggle" data-sid="${esc(s.id)}" role="checkbox" aria-checked="${!!s.done}"
          aria-label="${s.done ? 'Segna come da fare' : 'Segna come fatta'}: ${esc(s.day)} ${esc(s.type)}">${icon('check')}</button>
        <button class="session-main" data-act="open" data-sid="${esc(s.id)}" aria-expanded="${open}">
          <span class="session-top"><span class="day">${esc(s.day)}</span>${s.type ? `<span class="type-chip tone-${typeTone(s.type)}">${esc(s.type)}</span>` : ''}</span>
          <span class="workout">${esc(s.workout)}</span>
          ${meta.length ? `<span class="session-meta">${meta.join('<span class="dot">·</span>')}</span>` : ''}
        </button>
      </div>
      ${open ? editor(s) : ''}
    </li>`;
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
            <button role="radio" aria-checked="${fat === n}" class="fat-btn lvl-${n}${fat === n ? ' on' : ''}" data-act="fatigue" data-sid="${esc(s.id)}" data-val="${n}">${n}</button>`).join('')}
        </div>
        <div class="fatigue-scale"><span>facile</span><span>al limite</span></div>
      </div>
      <label class="field"><span class="field-label">Note</span>
        <textarea data-field="notes" data-sid="${esc(s.id)}" rows="2" maxlength="2000" placeholder="Come è andata? Dolori, sensazioni, km…">${esc(s.notes || '')}</textarea></label>
    </div>`;
}

function exercisesBlock(p) {
  const ex = sortedList(p.exercises);
  return `<div class="table-wrap"><table class="ex-table">
    <thead><tr><th>Esercizio</th><th>Serie</th><th>Ripetizioni</th><th>Note</th></tr></thead>
    <tbody>${ex.map(e => `<tr><td><strong>${esc(e.name)}</strong></td><td>${esc(e.sets)}</td><td>${esc(e.reps)}</td><td class="mute">${esc(e.notes)}</td></tr>`).join('')}</tbody>
  </table></div>`;
}

// ── andamento: una serie (fatica), linea 2px + punti, griglia tenue, tooltip al passaggio ──

function trendBlock(p) {
  const pts = fatigueSeries(p);
  const weeks = groupByWeek(p);
  const weekBars = `
    <div class="chart-card">
      <h3>Sedute fatte per settimana</h3>
      <div class="week-bars">${weeks.map(w => `
        <div class="wb" title="Settimana ${esc(w.week)}: ${w.done} di ${w.total}">
          <div class="wb-track"><span style="height:${Math.round((w.done / w.total) * 100)}%"></span></div>
          <span class="wb-val">${w.done}/${w.total}</span>
          <span class="wb-lab">S${esc(w.week)}</span>
        </div>`).join('')}</div>
    </div>`;
  if (pts.length < 1) {
    return weekBars + `<div class="chart-card"><h3>Fatica percepita</h3><p class="empty mute">Segna una seduta come fatta e dai un voto alla fatica (1–10) per vedere l'andamento.</p></div>`;
  }
  // disegnato alla larghezza reale (1 unità = 1 px): testi leggibili anche su telefono
  const W = Math.round(Math.min(Math.max(($('#plan-root')?.clientWidth || 640) - 34, 280), 880)), H = 240, L = 30, R = 12, T = 14, B = 34;
  const n = pts.length;
  const x = (i) => n === 1 ? (L + (W - R)) / 2 : L + (i * (W - L - R)) / (n - 1);
  const y = (v) => T + ((10 - v) * (H - T - B)) / 9;
  const grid = [1, 4, 7, 10].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${v}</text>`).join('');
  const line = pts.map((pt, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(pt.fatigue).toFixed(1)}`).join(' ');
  const step = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(W / 80))));
  const labels = pts.map((pt, i) => (i % step === 0 || i === n - 1)
    ? `<text x="${x(i)}" y="${H - 12}" class="axis" text-anchor="middle">S${esc(pt.week)} ${esc(String(pt.day).slice(0, 3))}</text>` : '').join('');
  const dots = pts.map((pt, i) => `
    <g class="pt" data-i="${i}">
      <circle cx="${x(i)}" cy="${y(pt.fatigue)}" r="14" class="hit"/>
      <circle cx="${x(i)}" cy="${y(pt.fatigue)}" r="4.5" class="dot-mark"/>
    </g>`).join('');
  const tipData = esc(JSON.stringify(pts.map(pt => ({ t: `Sett. ${pt.week} · ${pt.day}`, s: pt.type, v: pt.fatigue, d: pt.date ? formatDateIt(pt.date) : '' }))));
  return weekBars + `
    <div class="chart-card">
      <h3>Fatica percepita <span class="mute">(1 = facile, 10 = al limite)</span></h3>
      <div class="chart" data-tips="${tipData}">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fatica percepita per ognuna delle ${n} sedute fatte">
          ${grid}<path d="${line}" class="line"/>${dots}${labels}
        </svg>
        <div class="tip" hidden></div>
      </div>
      <details class="table-toggle"><summary>Vedi come tabella</summary>
        <table class="ex-table"><thead><tr><th>Seduta</th><th>Tipo</th><th>Data</th><th>Fatica</th></tr></thead>
        <tbody>${pts.map(pt => `<tr><td>Sett. ${esc(pt.week)} · ${esc(pt.day)}</td><td>${esc(pt.type)}</td><td>${esc(formatDateIt(pt.date))}</td><td>${esc(pt.fatigue)}</td></tr>`).join('')}</tbody></table>
      </details>
    </div>`;
}

function bindChartTips() {
  const chart = $('#plan-tab .chart');
  if (!chart) return;
  const tips = JSON.parse(chart.dataset.tips || '[]');
  const tip = chart.querySelector('.tip');
  const show = (g) => {
    const d = tips[+g.dataset.i];
    if (!d) return;
    $$('.pt.on', chart).forEach(e => e.classList.remove('on'));
    g.classList.add('on');
    tip.replaceChildren();
    const a = document.createElement('strong'); a.textContent = `Fatica ${d.v}/10`;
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
      const out = {};
      for (const [k, v] of Object.entries(u)) out[`sessions/${sid}/${k}`] = v;
      await write(out);
      if (u.done) toast(`Fatta: ${s.day} · ${s.type || 'seduta'}`, 'ok');
      return;
    }
    case 'fatigue': {
      const s = p?.sessions?.[sid];
      const v = +btn.dataset.val;
      await write({ [`sessions/${sid}/fatigue`]: s?.fatigue === v ? null : v });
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
          <p class="sheet-msg">Tutte le sedute tornano "da fare", senza data né fatica. Le sedute del piano restano.</p>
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
}

function onInput(e) {
  const t = e.target;
  if (t.dataset.field === 'notes') saveNotes(t.dataset.sid, t.value);
}

/** Prima di lasciare la vista: salva subito le note ancora in attesa. */
export function flushPending() {
  saveNotes.flush();
}
