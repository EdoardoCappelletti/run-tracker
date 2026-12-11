// profile.js — pagina "Il mio profilo" (#/profilo): dati personali, livello, obiettivo e tempo disponibile,
// salute, scarpe, account. Ogni campo si salva da solo (al cambio), tutto facoltativo e privato.
import { state } from '../utils/state.js';
import { $, esc, icon, toast } from '../utils/dom.js';
import {
  SEXES, LEVELS, NONSTOP, nonstopLabel, GOALS, SESSION_MINUTES, PLACES, WEEK_DAYS,
  getProfile, listOf, parseProfileField, profileWrite, ageFrom, pace5k, formatTime, displayName, initials, profileCompleteness,
} from '../logic/profile.js';
import { diaryEntries, shoesList, formatPace, todayIso } from '../logic/planStats.js';
import { formatDistance } from '../logic/csvPlan.js';
import { manageShoes } from '../ui/shoes.js';
import { renderAccount } from '../ui/accountMenu.js';

let goHome = () => {};
let savedTimer = null;
const errors = {};   // campo → messaggio (finché non lo correggi)

export function initProfile(nav) {
  goHome = nav.goHome;
  const view = $('#view-profile');
  view.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act], [data-chip]');
    if (!b) return;
    if (b.dataset.act === 'home') return goHome();
    if (b.dataset.act === 'shoes') return manageShoes(!shoesList(state.plans).length);
    if (b.dataset.act === 'signout') return $('#btn-signout').click();
    if (b.dataset.chip) return onChip(b);
  });
  view.addEventListener('change', (e) => {
    const f = e.target.closest('[data-pf]');
    if (!f) return;
    const key = f.dataset.pf;
    const raw = f.type === 'checkbox' ? String(f.checked) : f.value;
    save(key, raw);
  });
}

function onChip(b) {
  const key = b.dataset.chip, v = b.dataset.v, p = getProfile(state.plans);
  if (key === 'days' || key === 'places') {
    const all = (key === 'days' ? WEEK_DAYS : PLACES).map(x => x.id);
    const cur = listOf(p[key], all);
    const next = cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
    return save(key, next.join(','), b);
  }
  // scelta singola: ritoccare quella già scelta la toglie
  save(key, String(p[key] ?? '') === v ? '' : v, b);
}

async function save(key, raw, focusEl) {
  const r = parseProfileField(key, raw);
  if (r.error) { errors[key] = r.error; showError(key); return; }
  delete errors[key]; showError(key);
  const cur = getProfile(state.plans)[key];
  if ((cur ?? null) === r.value) return;
  const w = profileWrite(state.plans, { [key]: r.value });
  const refocus = focusEl ? { chip: focusEl.dataset.chip, v: focusEl.dataset.v } : null;
  try {
    if (w.create) await state.store.createPlan(w.create);
    else await state.store.updatePlan(w.planId, w.updates);
  } catch (err) { toast('Salvataggio non riuscito: ' + (err.message || err), 'error'); return; }
  showSaved();
  if (refocus) requestAnimationFrame(() => $(`#view-profile [data-chip="${refocus.chip}"][data-v="${CSS.escape(refocus.v)}"]`)?.focus({ preventScroll: true }));
}

function showError(key) {
  const box = $(`#view-profile [data-err="${key}"]`);
  if (!box) return;
  box.textContent = errors[key] || '';
  box.hidden = !errors[key];
  $(`#view-profile [data-pf="${key}"]`)?.setAttribute('aria-invalid', errors[key] ? 'true' : 'false');
}

function showSaved() {
  const s = $('#pf-saved');
  if (!s) return;
  s.innerHTML = `${icon('check')} Salvato`;
  s.classList.add('on');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => s.classList.remove('on'), 1800);
}

// ── disegno ─────────────────────────────────────────────────────

const chip = (key, v, label, on, extra = '') =>
  `<button class="chip${on ? ' on' : ''}" type="button" data-chip="${key}" data-v="${esc(v)}" aria-pressed="${on}"${extra}>${label}</button>`;

const field = (key, label, input, hint = '') => `
  <label class="field pf-field"><span class="field-label">${label}</span>${input}
    ${hint ? `<span class="pf-hint mute">${hint}</span>` : ''}
    <span class="pf-err" data-err="${key}" role="alert"${errors[key] ? '' : ' hidden'}>${esc(errors[key] || '')}</span></label>`;

function heroCard(p, u, local) {
  const name = displayName(p, local ? null : u);
  const age = ageFrom(p.birthDate);
  const all = diaryEntries(state.plans);
  const km = all.reduce((s, e) => s + (e.distance || 0), 0);
  const first = all.filter(e => e.date).map(e => e.date).sort()[0];
  const c = profileCompleteness(p);
  const sub = [local ? 'Salvato su questo dispositivo' : u.email, age != null ? `${age} anni` : ''].filter(Boolean).join(' · ');
  return `
    <section class="pf-hero" aria-label="Riepilogo del profilo">
      <div class="pf-id">
        <span class="avatar xl" aria-hidden="true">${esc(initials(name === 'Il mio profilo' ? (u.email || 'P') : name))}</span>
        <div class="pf-who"><h2>${esc(name)}</h2>${sub ? `<p class="mute">${esc(sub)}</p>` : ''}</div>
      </div>
      <div class="pf-stats">
        <span><strong>${all.length}</strong> attività</span>
        <span><strong>${formatDistance(Math.round(km * 10) / 10) || 0}</strong> km</span>
        ${first ? `<span>dal <strong>${first.slice(0, 4)}</strong></span>` : ''}
      </div>
      ${c.pct < 100 ? `
      <div class="pf-complete">
        <p><strong>Profilo completo al ${c.pct}%</strong><span class="mute"> · servirà per creare piani su misura</span></p>
        <span class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${c.pct}" aria-label="Profilo completo al ${c.pct}%"><span style="width:${c.pct}%"></span></span>
      </div>` : `<p class="pf-done">${icon('check')} Profilo completo</p>`}
    </section>`;
}

function shoesBlock() {
  const list = shoesList(state.plans).filter(x => !x.retired);
  return `
    <section class="pf-card">
      <h3>${icon('shoe')} Le mie scarpe</h3>
      ${list.length ? `<ul class="pf-shoes">${list.map(x => `<li><span>${esc(x.name)}${x.isDefault ? ' <span class="mute">· di solito</span>' : ''}</span><span class="mute nowrap">${formatDistance(x.km) || 0} / ${x.limit} km</span></li>`).join('')}</ul>`
        : '<p class="mute">Aggiungi le scarpe con cui corri: i km si sommano da soli e ti avviso quando è ora di cambiarle.</p>'}
      <button class="btn ghost" type="button" data-act="shoes">${icon(list.length ? 'edit' : 'plus')} ${list.length ? 'Gestisci le scarpe' : 'Aggiungi scarpe'}</button>
    </section>`;
}

export function renderProfile() {
  const root = $('#profile-root');
  if (!root) return;
  document.title = 'Profilo · Run Tracker';
  const u = state.user || {}, local = state.store?.mode === 'local';
  const p = getProfile(state.plans);

  // se stai scrivendo in un campo, lo ritrovi com'era (testo e cursore) dopo il ridisegno
  const a = document.activeElement, keep = a && root.contains(a) && a.dataset.pf
    ? { key: a.dataset.pf, value: a.value, s: a.selectionStart, e: a.selectionEnd } : null;

  const days = listOf(p.days, WEEK_DAYS.map(d => d.id)), places = listOf(p.places, PLACES.map(x => x.id));
  const pace = pace5k(p.time5k);
  const today = todayIso();
  root.innerHTML = `
    <header class="plan-head">
      <button class="icon-btn" data-act="home" aria-label="Torna alla home">${icon('back')}</button>
      <h1 class="plan-title">Il mio profilo</h1>
      <span class="pf-saved" id="pf-saved" role="status" aria-live="polite"></span>
    </header>
    ${heroCard(p, u, local)}

    <section class="pf-card">
      <h3>${icon('user')} Dati personali</h3>
      <div class="pf-grid">
        ${field('firstName', 'Nome', `<input data-pf="firstName" value="${esc(p.firstName || '')}" maxlength="40" autocomplete="given-name" placeholder="Nome">`)}
        ${field('lastName', 'Cognome', `<input data-pf="lastName" value="${esc(p.lastName || '')}" maxlength="40" autocomplete="family-name" placeholder="Cognome">`)}
        ${field('height', 'Altezza (cm)', `<input data-pf="height" inputmode="numeric" value="${p.height ?? ''}" placeholder="es. 175">`)}
        ${field('weight', 'Peso (kg)', `<input data-pf="weight" inputmode="decimal" value="${p.weight != null ? String(p.weight).replace('.', ',') : ''}" placeholder="es. 70,5">`)}
        ${field('birthDate', 'Data di nascita', `<input type="date" data-pf="birthDate" value="${esc(p.birthDate || '')}" max="${today}" autocomplete="bday">`)}
      </div>
      <fieldset class="field"><legend class="field-label">Sesso</legend>
        <div class="f-chips">${SEXES.map(x => chip('sex', x.id, esc(x.label), p.sex === x.id)).join('')}</div>
      </fieldset>
    </section>

    <section class="pf-card">
      <h3>${icon('flame')} Il tuo livello</h3>
      <fieldset class="field"><legend class="field-label">Come ti definiresti</legend>
        <div class="pf-levels">${LEVELS.map(l => chip('level', l.id, `<strong>${esc(l.label)}</strong><span>${esc(l.desc)}</span>`, p.level === l.id, ' data-level')).join('')}</div>
      </fieldset>
      <fieldset class="field"><legend class="field-label">Riesci a correre senza fermarti per</legend>
        <div class="f-chips">${NONSTOP.map(m => chip('nonstop', String(m), nonstopLabel(m), p.nonstop === m)).join('')}</div>
      </fieldset>
      <div class="pf-grid">
        ${field('weeklyKm', 'Km a settimana', `<input data-pf="weeklyKm" inputmode="decimal" value="${p.weeklyKm != null ? String(p.weeklyKm).replace('.', ',') : ''}" placeholder="es. 15">`, 'Quanti ne fai adesso (0 se non corri)')}
        ${field('time5k', 'Tempo sui 5 km', `<input data-pf="time5k" inputmode="numeric" value="${formatTime(p.time5k)}" placeholder="es. 28:30">`, pace ? `Passo ${formatPace(pace)} /km` : 'Facoltativo: il tuo tempo recente')}
      </div>
    </section>

    <section class="pf-card">
      <h3>${icon('target')} Obiettivo e tempo</h3>
      <fieldset class="field"><legend class="field-label">Obiettivo principale</legend>
        <div class="f-chips">${GOALS.map(g => chip('goal', g.id, esc(g.label), p.goal === g.id)).join('')}</div>
      </fieldset>
      <fieldset class="field"><legend class="field-label">Giorni in cui puoi allenarti</legend>
        <div class="f-chips f-week">${WEEK_DAYS.map(d => chip('days', d.id, d.label, days.includes(d.id))).join('')}</div>
        <span class="pf-hint mute">${days.length ? `${days.length} ${days.length === 1 ? 'giorno' : 'giorni'} a settimana` : 'Scegline almeno 2 o 3'}</span>
      </fieldset>
      <fieldset class="field"><legend class="field-label">Tempo per ogni allenamento</legend>
        <div class="f-chips">${SESSION_MINUTES.map(m => chip('sessionMin', String(m), m >= 90 ? '90 min o più' : `${m} min`, p.sessionMin === m)).join('')}</div>
      </fieldset>
      <fieldset class="field"><legend class="field-label">Dove ti alleni</legend>
        <div class="f-chips">${PLACES.map(x => chip('places', x.id, esc(x.label), places.includes(x.id))).join('')}</div>
      </fieldset>
      <label class="check-line"><input type="checkbox" data-pf="strength"${p.strength ? ' checked' : ''}> Voglio anche esercizi di rinforzo</label>
    </section>

    <section class="pf-card">
      <h3>${icon('heart')} Salute</h3>
      ${field('injuries', 'Infortuni o limitazioni', `<textarea data-pf="injuries" rows="2" maxlength="500" placeholder="Es. ginocchio destro, mal di schiena…">${esc(p.injuries || '')}</textarea>`,
        'Se hai dolori o problemi di salute, senti un medico prima di iniziare un piano.')}
    </section>

    ${shoesBlock()}

    <section class="pf-card">
      <h3>${icon('lock')} Account e privacy</h3>
      <p class="mute">${local ? 'I dati sono salvati solo in questo browser.' : `Accesso con <strong>${esc(u.email || u.name || '')}</strong>.`} I dati del profilo sono <strong>privati</strong>: li vedi solo tu e non vengono mai condivisi, nemmeno quando condividi un piano.</p>
      ${local ? '' : `<button class="btn ghost danger-text" type="button" data-act="signout">${icon('logout')} Esci</button>`}
    </section>`;

  if (keep) {
    const el = root.querySelector(`[data-pf="${keep.key}"]`);
    if (el) {
      if ('value' in el && el.type !== 'checkbox' && el.type !== 'date') el.value = keep.value;
      el.focus({ preventScroll: true });
      try { if (keep.s != null) el.setSelectionRange(keep.s, keep.e); } catch { /* date: niente cursore */ }
    }
  }
  renderAccount();
}
