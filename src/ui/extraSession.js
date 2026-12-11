// extraSession.js — "Attività fuori piano": una corsa non prevista (con un amico, una gara…) che conta
// in diario, totali dell'anno e record. Si salvano nel piano nascosto "Fuori piano" (kind: 'extra'),
// creato alla prima attività. Lo stesso foglio serve per aggiungere, modificare ed eliminare.
import { openCustom, askConfirm } from './dialogs.js';
import { esc, toast } from '../utils/dom.js';
import { state } from '../utils/state.js';
import { newId } from '../logic/planEdit.js';
import {
  FATIGUE_SCALE, paceSec, formatPace, personalRecords, todayIso, typeTone,
  EXTRA_TYPES, extraPlanId, extraSession, extraPlanRecord, isExtraPlan,
} from '../logic/planStats.js';
import { parseDistance, parseDuration, formatDistance } from '../logic/csvPlan.js';
import { announceRecordsBetween } from './doneFlow.js';
import { shoePicker, bindShoePicker, watchShoes } from './shoes.js';
import { watchLoad } from './weekCare.js';
import { shoeForSession } from '../logic/planStats.js';

const NOTES_MAX = 2000;

/** Foglio. s = attività esistente (modifica) o null (nuova). Ritorna {date,type,distance,duration,fatigue,notes} | {remove:true} | null. */
function extraSheet(s) {
  const editing = !!s;
  let fat = Number.isInteger(s?.fatigue) ? s.fatigue : null;
  let type = s?.type || 'Corsa';
  const shoeSel = shoeForSession(state.plans, s || { type });
  return openCustom((body, done) => {
    body.innerHTML = `
      <h2 class="sheet-title">${editing ? 'Attività fuori piano' : 'Aggiungi un’attività fuori piano'}</h2>
      <p class="mute x-intro">${editing ? 'Correggi i dati o eliminala.' : 'Una corsa non prevista dai piani: con un amico, una gara, una camminata… Conta nel diario, nei totali e nei record.'}</p>
      <form class="sheet-form done-form" novalidate>
        <div class="field-row">
          <label class="field"><span class="field-label">Data</span>
            <input name="date" type="date" required max="${todayIso()}" value="${esc(s?.date || todayIso())}"></label>
        </div>
        <fieldset class="field"><legend class="field-label">Tipo</legend>
          <div class="f-chips x-types">${EXTRA_TYPES.map(t => `<button type="button" class="chip${t === type ? ' on' : ''}" data-type="${esc(t)}" aria-pressed="${t === type}"${t === type ? ' autofocus' : ''}><span class="dot-tone tone-${typeTone(t)}"></span>${esc(t)}</button>`).join('')}</div>
          <input name="type" class="x-type-in" maxlength="60" autocomplete="off" placeholder="Oppure scrivi tu, es. Trail" value="${esc(EXTRA_TYPES.includes(type) ? '' : type)}" aria-label="Altro tipo">
        </fieldset>
        <div class="field"><span class="field-label">Fatica percepita <span class="mute">(facolt.)</span></span>
          <div class="fatigue" role="radiogroup" aria-label="Fatica da 1 a 10">
            ${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `
              <button type="button" role="radio" aria-checked="${fat === n}" aria-label="${n}: ${esc(FATIGUE_SCALE[n].label)}"
                class="fat-btn lvl-${n}${fat === n ? ' on' : ''}" data-val="${n}">${n}</button>`).join('')}
          </div>
          <div class="fatigue-scale"><span>1 molto facile</span><span>10 al limite</span></div>
          <p class="fatigue-desc" aria-live="polite"></p>
        </div>
        <div class="field-row">
          <label class="field"><span class="field-label">Km</span>
            <input name="distance" inputmode="decimal" autocomplete="off" placeholder="es. 6,5" value="${esc(Number.isFinite(s?.distance) ? formatDistance(s.distance) : '')}"></label>
          <label class="field"><span class="field-label">Durata <span class="mute">(min)</span></span>
            <input name="duration" inputmode="numeric" autocomplete="off" placeholder="40 o 1:05" value="${esc(s?.duration ?? '')}"></label>
        </div>
        <p class="pace-line" aria-live="polite" hidden></p>
        ${shoePicker(shoeSel)}
        <label class="field"><span class="field-label">Note <span class="mute">(facoltative)</span></span>
          <textarea name="notes" rows="3" maxlength="${NOTES_MAX}" placeholder="Con chi, dove, sensazioni…">${esc(s?.notes || '')}</textarea></label>
        <p class="form-error" role="alert" hidden></p>
        <div class="sheet-actions">
          ${editing ? '<button class="btn ghost danger-text" type="button" data-x="remove">Elimina</button>' : '<button class="btn ghost" type="button" data-x="cancel">Annulla</button>'}
          <button class="btn primary" type="submit">${editing ? 'Salva' : 'Aggiungi'}</button>
        </div>
      </form>`;
    const form = body.querySelector('form');
    const f = (n) => form.elements.namedItem(n);
    const getShoe = bindShoePicker(body, shoeSel);
    const desc = body.querySelector('.fatigue-desc');
    const paint = () => {
      body.querySelectorAll('.fat-btn').forEach(b => {
        const on = +b.dataset.val === fat;
        b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
      });
      desc.innerHTML = fat ? `<strong>${fat} · ${esc(FATIGUE_SCALE[fat].label)}</strong> — ${esc(FATIGUE_SCALE[fat].hint)}` : '';
    };
    const paintTypes = () => body.querySelectorAll('[data-type]').forEach(b => {
      const on = b.dataset.type === type && !f('type').value.trim();
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    const paceLine = body.querySelector('.pace-line');
    const paintPace = () => {
      const p = paceSec(parseDistance(f('distance').value), parseDuration(f('duration').value));
      paceLine.hidden = p == null;
      paceLine.innerHTML = p == null ? '' : `Passo medio <strong>${formatPace(p)} /km</strong>`;
    };
    body.querySelectorAll('[data-type]').forEach(b => { b.onclick = () => { type = b.dataset.type; f('type').value = ''; paintTypes(); }; });
    f('type').addEventListener('input', paintTypes);
    f('distance').addEventListener('input', paintPace);
    f('duration').addEventListener('input', paintPace);
    body.querySelectorAll('.fat-btn').forEach(b => { b.onclick = () => { fat = fat === +b.dataset.val ? null : +b.dataset.val; paint(); }; });
    body.querySelector('[data-x="cancel"]')?.addEventListener('click', () => done(null));
    body.querySelector('[data-x="remove"]')?.addEventListener('click', () => done({ remove: true }));
    form.onsubmit = (e) => {
      e.preventDefault();
      const err = body.querySelector('.form-error');
      const date = f('date').value;
      const distance = parseDistance(f('distance').value);
      const duration = parseDuration(f('duration').value);
      const bad = !/^\d{4}-\d{2}-\d{2}$/.test(date) ? 'Scegli la data.'
        : date > todayIso() ? 'La data non può essere nel futuro.'
        : Number.isNaN(distance) ? 'Km: scrivi un numero, es. 6,5.'
        : Number.isNaN(duration) ? 'Durata: minuti, es. 40 oppure 1:05.'
        : distance == null && duration == null ? 'Scrivi almeno i km o la durata.' : '';
      if (bad) {
        err.textContent = bad; err.hidden = false;
        f(bad.startsWith('Km') || bad.startsWith('Scrivi') ? 'distance' : bad.startsWith('Durata') ? 'duration' : 'date').focus();
        return;
      }
      done({ date, type: f('type').value.trim() || type, distance, duration, fatigue: fat, notes: f('notes').value.trim().slice(0, NOTES_MAX), shoe: getShoe() });
    };
    paint(); paintTypes(); paintPace();
  }).then(v => v ?? null);
}

/** Aggiunge un’attività fuori piano (crea il piano nascosto la prima volta). */
export async function addExtraSession() {
  const v = await extraSheet(null);
  if (!v) return;
  const before = personalRecords(state.plans);
  const shoeCheck = watchShoes(), loadCheckAfter = watchLoad();
  const sid = newId('x');
  const session = extraSession(v);
  const planId = extraPlanId(state.plans);
  try {
    if (planId) await state.store.updatePlan(planId, { [`sessions/${sid}`]: session });
    else await state.store.createPlan(extraPlanRecord(sid, session));
  } catch (err) {
    console.error(err);
    toast('Salvataggio non riuscito: ' + (err.message || err), 'error');
    return;
  }
  toast(`Aggiunta: ${session.type} di ${session.day.toLowerCase()} ${Number(v.date.slice(8))}`, 'ok', {
    label: 'Annulla',
    run: () => { const id = extraPlanId(state.plans); if (id) state.store.updatePlan(id, { [`sessions/${sid}`]: null }); },
  });
  if (session.distance != null || session.duration != null) announceRecordsBetween(before, state.plans);
  shoeCheck();
  loadCheckAfter();
}

/** Modifica o elimina un’attività fuori piano. */
export async function editExtraSession(planId, sid) {
  const plan = state.plans?.[planId];
  const s = plan?.sessions?.[sid];
  if (!s || !isExtraPlan(plan)) return;
  const v = await extraSheet(s);
  if (!v) return;
  if (v.remove) {
    const ok = await askConfirm({ title: 'Eliminare questa attività?', message: `${s.type} del ${s.date.split('-').reverse().join('/')} sparisce dal diario, dai totali e dai record.`, ok: 'Elimina', danger: true });
    if (!ok) return;
    await state.store.updatePlan(planId, { [`sessions/${sid}`]: null });
    toast('Attività eliminata', 'ok', { label: 'Annulla', run: () => state.store.updatePlan(planId, { [`sessions/${sid}`]: s }) });
    return;
  }
  const shoeCheck = watchShoes(), loadCheckAfter = watchLoad();
  await state.store.updatePlan(planId, { [`sessions/${sid}`]: extraSession(v, s.order) });
  shoeCheck();
  loadCheckAfter();
  toast('Attività aggiornata', 'ok');
}
