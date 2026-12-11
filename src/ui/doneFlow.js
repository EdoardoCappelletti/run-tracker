// doneFlow.js — "Fatta" dalla prossima attività (home e piano): segna fatta subito, poi chiede com'è andata
// (fatica 1–10 con etichette + note) in un foglio. "Salta" lascia solo la spunta; alla fine compare
// "Annulla" che riporta TUTTO com'era (fatta, data, fatica, note).
import { openCustom } from './dialogs.js';
import { esc, toast } from '../utils/dom.js';
import { state } from '../utils/state.js';
import { toggleDoneUpdates, undoUpdates, skipUpdates, FATIGUE_SCALE, paceSec, formatPace, personalRecords, brokenRecords } from '../logic/planStats.js';
import { parseDistance, parseDuration, formatDistance, formatDuration } from '../logic/csvPlan.js';
import { shoePicker, bindShoePicker, watchShoes } from './shoes.js';
import { watchLoad } from './weekCare.js';
import { shoeForSession } from '../logic/planStats.js';

const NOTES_MAX = 2000;

/** Foglio "Com'è andata?". Ritorna { fatigue|null, notes } | { undo: true } | null (Salta / chiuso). */
/** prefill: valori proposti (es. { duration } dal timer) se l’attività non li ha già. */
export function doneSheet(session, prefill = {}) {
  const what = [session.day, session.type].filter(Boolean).join(' · ') || 'Attività';
  let fat = Number.isInteger(session.fatigue) ? session.fatigue : null;
  const shoe = shoeForSession(state.plans, session);
  return openCustom((body, done) => {
    body.innerHTML = `
      <h2 class="sheet-title">Com'è andata?</h2>
      <p class="mute done-what">${esc(what)} segnata come fatta.</p>
      <form class="sheet-form done-form" novalidate>
        <div class="field"><span class="field-label">Fatica percepita</span>
          <div class="fatigue" role="radiogroup" aria-label="Fatica da 1 a 10">
            ${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `
              <button type="button" role="radio" aria-checked="${fat === n}" aria-label="${n}: ${esc(FATIGUE_SCALE[n].label)}"
                class="fat-btn lvl-${n}${fat === n ? ' on' : ''}" data-val="${n}">${n}</button>`).join('')}
          </div>
          <div class="fatigue-scale"><span>1 molto facile</span><span>10 al limite</span></div>
          <p class="fatigue-desc" aria-live="polite"></p>
        </div>
        <div class="field-row">
          <label class="field"><span class="field-label">Km <span class="mute">(facolt.)</span></span>
            <input name="distance" inputmode="decimal" autocomplete="off" placeholder="es. 4,2" value="${esc(Number.isFinite(session.distance) ? formatDistance(session.distance) : '')}"></label>
          <label class="field"><span class="field-label">Durata <span class="mute">(min)</span></span>
            <input name="duration" inputmode="numeric" autocomplete="off" placeholder="40 o 1:05" value="${esc(session.duration ?? prefill.duration ?? '')}"></label>
        </div>
        <p class="pace-line" aria-live="polite" hidden></p>
        ${shoePicker(shoe)}
        <label class="field"><span class="field-label">Note <span class="mute">(facoltative)</span></span>
          <textarea name="notes" rows="3" maxlength="${NOTES_MAX}" placeholder="Come è andata? Dolori, sensazioni…">${esc(session.notes || '')}</textarea></label>
        <p class="form-error" role="alert" hidden></p>
        <div class="sheet-actions">
          <button class="btn ghost" type="button" data-x="skip">Salta</button>
          <button class="btn primary" type="submit">Salva</button>
        </div>
        <p class="done-undo"><button class="link-btn" type="button" data-x="undo">Segnata per sbaglio? Annulla “Fatta”</button></p>
      </form>`;
    const form = body.querySelector('form');
    const getShoe = bindShoePicker(body, shoe);
    const desc = body.querySelector('.fatigue-desc');
    const paint = () => {
      body.querySelectorAll('.fat-btn').forEach(b => {
        const on = +b.dataset.val === fat;
        b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
      });
      desc.innerHTML = fat
        ? `<strong>${fat} · ${esc(FATIGUE_SCALE[fat].label)}</strong> — ${esc(FATIGUE_SCALE[fat].hint)}`
        : 'Quanto è stata dura? Pensa a quanto riuscivi a parlare mentre correvi.';
    };
    const paceLine = body.querySelector('.pace-line');
    const paintPace = () => {
      const p = paceSec(parseDistance(form.elements.namedItem('distance').value), parseDuration(form.elements.namedItem('duration').value));
      paceLine.hidden = p == null;
      paceLine.innerHTML = p == null ? '' : `Passo medio <strong>${formatPace(p)} /km</strong>`;
    };
    form.elements.namedItem('distance').addEventListener('input', paintPace);
    form.elements.namedItem('duration').addEventListener('input', paintPace);
    paintPace();
    body.querySelectorAll('.fat-btn').forEach(b => { b.onclick = () => { fat = fat === +b.dataset.val ? null : +b.dataset.val; paint(); }; });
    body.querySelector('[data-x="skip"]').onclick = () => done(null);
    body.querySelector('[data-x="undo"]').onclick = () => done({ undo: true });
    form.onsubmit = (e) => {
      e.preventDefault();
      const err = body.querySelector('.form-error');
      const distance = parseDistance(form.elements.namedItem('distance').value);
      const duration = parseDuration(form.elements.namedItem('duration').value);
      const bad = Number.isNaN(distance) ? 'Km: scrivi un numero, es. 4,2.' : Number.isNaN(duration) ? 'Durata: minuti, es. 40 oppure 1:05.' : '';
      if (bad) { err.textContent = bad; err.hidden = false; form.elements.namedItem(Number.isNaN(distance) ? 'distance' : 'duration').focus(); return; }
      done({ fatigue: fat, distance, duration, notes: form.elements.namedItem('notes').value.trim().slice(0, NOTES_MAX), shoe: getShoe() });
    };
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); }
    });
    paint();
  }).then(v => v ?? null);
}

/**
 * Flusso completo. write(updates) salva aggiornamenti relativi al piano ("sessions/sid/done": true…)
 * e deve rifiutare (o gestire da sé) gli errori.
 */
export async function completeSession(sid, session, write, prefill = {}) {
  if (!session || session.done) return;
  const paths = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`sessions/${sid}/${k}`, v]));
  // record prima dell’attività (per dire "Nuovo record!" se km/durata ne battono uno)
  const plansNow = state.plans || {};
  const planId = Object.keys(plansNow).find(id => plansNow[id]?.sessions?.[sid] === session);
  const recBefore = planId ? personalRecords(plansNow) : null;
  const shoeCheck = watchShoes(), loadCheckAfter = watchLoad();
  const u = toggleDoneUpdates(session);
  await write(paths(u));
  const r = await doneSheet(session, prefill);
  const back = { ...undoUpdates(session, u), fatigue: session.fatigue ?? null, notes: session.notes ?? null,
    distance: session.distance ?? null, duration: session.duration ?? null, shoe: session.shoe ?? null };
  if (r?.undo) {
    await write(paths(back));
    toast('Annullato: l’attività è di nuovo da fare');
    return;
  }
  if (r) {
    const extra = {};
    if ((r.fatigue ?? null) !== (session.fatigue ?? null)) extra.fatigue = r.fatigue ?? null;
    if ((r.notes || '') !== (session.notes || '')) extra.notes = r.notes || null;
    if ((r.distance ?? null) !== (session.distance ?? null)) extra.distance = r.distance ?? null;
    if ((r.duration ?? null) !== (session.duration ?? null)) extra.duration = r.duration ?? null;
    if ((r.shoe || null) !== (session.shoe || null)) extra.shoe = r.shoe || null;
    if (Object.keys(extra).length) await write(paths(extra));
  }
  const what = [session.day, session.type].filter(Boolean).join(' · ') || 'attività';
  toast(`Fatta: ${what}`, 'ok', { label: 'Annulla', run: () => write(paths(back)) });
  if (recBefore && r && (r.distance != null || r.duration != null)) announceRecords(recBefore, plansNow, planId, sid, { ...session, ...u, ...r });
  shoeCheck();
  loadCheckAfter();
}

const RECORD_TEXT = {
  longestRun: (v) => `corsa più lunga, ${formatDistance(v)} km`,
  bestPace: (v) => `passo migliore, ${formatPace(v)} /km`,
  longestTime: (v) => `attività più lunga, ${formatDuration(v)}`,
  bestWeek: (v) => `settimana con più km, ${formatDistance(v)} km`,
};

function announceRecords(before, plans, planId, sid, after) {
  const plan = plans[planId];
  const next = { ...plans, [planId]: { ...plan, sessions: { ...plan.sessions, [sid]: { ...after, done: true } } } };
  announceRecordsBetween(before, next);
}

/** Toast "🏆 Nuovo record" confrontando i record di prima con quelli dei piani `next`. */
export function announceRecordsBetween(before, next) {
  const rec = personalRecords(next);
  const keys = brokenRecords(before, rec);
  if (!keys.length) return;
  toast(`🏆 Nuovo record: ${keys.map(k => RECORD_TEXT[k](rec[k].value)).join(' · ')}`, 'record');
}

/** "Salta" / "Non saltare": il piano va avanti senza segnarla fatta; toast con Annulla. */
export async function skipSession(sid, session, write) {
  if (!session || session.done) return;
  const u = skipUpdates(session);
  const back = undoUpdates(session, u);
  const paths = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`sessions/${sid}/${k}`, v]));
  await write(paths(u));
  const what = [session.day, session.type].filter(Boolean).join(' · ') || 'attività';
  toast(u.skipped ? `Saltata: ${what}` : `Di nuovo da fare: ${what}`, '', { label: 'Annulla', run: () => write(paths(back)) });
}
