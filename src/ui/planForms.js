// planForms.js — fogli per creare/modificare: piano nuovo, seduta, promemoria, esercizio.
// Ritornano i valori già validati (logic/planEdit.js) oppure null se si annulla.
import { openCustom } from './dialogs.js';
import { esc } from '../utils/dom.js';
import { DAYS, DAY_SHORT, MAX_WEEK, sanitizeSession, sanitizeInfo, sanitizeExercise } from '../logic/planEdit.js';

function formSheet(title, fieldsHtml, okLabel, validate) {
  return openCustom((body, done) => {
    body.innerHTML = `
      <h2 class="sheet-title">${esc(title)}</h2>
      <form class="sheet-form" novalidate>
        ${fieldsHtml}
        <p class="form-error" role="alert" hidden></p>
        <div class="sheet-actions">
          <button class="btn ghost" type="button" data-x="cancel">Annulla</button>
          <button class="btn primary" type="submit">${esc(okLabel)}</button>
        </div>
      </form>`;
    const form = body.querySelector('form');
    const err = body.querySelector('.form-error');
    body.querySelector('[data-x="cancel"]').onclick = () => done(null);
    form.onsubmit = (e) => {
      e.preventDefault();
      const r = validate(form);
      if (r.error) { err.textContent = r.error; err.hidden = false; return; }
      done(r.value);
    };
    // Invio nella textarea va a capo; Cmd/Ctrl+Invio salva
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); }
    });
  }).then(v => v ?? null);
}

const options = (list) => list.map(v => `<option value="${esc(v)}"></option>`).join('');

/** Seduta: { week, day, type, workout } */
export function sessionForm({ title = 'Nuova seduta', ok = 'Aggiungi', initial = {}, types = [] } = {}) {
  const i = { week: 1, day: '', type: '', workout: '', ...initial };
  return formSheet(title, `
    <div class="field-row">
      <label class="field narrow"><span class="field-label">Settimana</span>
        <input name="week" type="number" inputmode="numeric" min="1" max="${MAX_WEEK}" value="${esc(i.week)}" required></label>
      <label class="field"><span class="field-label">Giorno</span>
        <input name="day" list="dl-days" maxlength="40" value="${esc(i.day)}" placeholder="Lunedì" autocomplete="off"></label>
    </div>
    <datalist id="dl-days">${options([...DAYS, 'Sab/Dom'])}</datalist>
    <label class="field"><span class="field-label">Tipo</span>
      <input name="type" list="dl-types" maxlength="60" value="${esc(i.type)}" placeholder="Corsa, Camminata in salita, Test…" autocomplete="off"></label>
    <datalist id="dl-types">${options(types)}</datalist>
    <label class="field"><span class="field-label">Allenamento</span>
      <textarea name="workout" rows="3" maxlength="2000" placeholder="Es. 6 × (3' corsa / 1'30&quot; camminata). Poi pesi 25'" ${i.day ? 'autofocus' : ''}>${esc(i.workout)}</textarea></label>`,
    ok, (f) => sanitizeSession({ week: f.week.value, day: f.day.value, type: f.type.value, workout: f.workout.value }));
}

/** Promemoria: { label, value } */
export function infoForm({ title = 'Nuovo promemoria', ok = 'Aggiungi', initial = {} } = {}) {
  const i = { label: '', value: '', ...initial };
  return formSheet(title, `
    <label class="field"><span class="field-label">Titolo</span>
      <input name="label" maxlength="80" value="${esc(i.label)}" placeholder="Ritmo corsa" required></label>
    <label class="field"><span class="field-label">Testo</span>
      <textarea name="value" rows="3" maxlength="2000" placeholder="8-8,5 km/h, pendenza 1%: devi riuscire a parlare">${esc(i.value)}</textarea></label>`,
    ok, (f) => sanitizeInfo({ label: f.label.value, value: f.value.value }));
}

/** Esercizio: { name, sets, reps, notes } */
export function exerciseForm({ title = 'Nuovo esercizio', ok = 'Aggiungi', initial = {} } = {}) {
  const i = { name: '', sets: '', reps: '', notes: '', ...initial };
  return formSheet(title, `
    <label class="field"><span class="field-label">Esercizio</span>
      <input name="name" maxlength="120" value="${esc(i.name)}" placeholder="Squat" required></label>
    <div class="field-row">
      <label class="field"><span class="field-label">Serie</span><input name="sets" maxlength="40" value="${esc(i.sets)}" placeholder="3"></label>
      <label class="field"><span class="field-label">Ripetizioni</span><input name="reps" maxlength="60" value="${esc(i.reps)}" placeholder="8-10"></label>
    </div>
    <label class="field"><span class="field-label">Note</span>
      <input name="notes" maxlength="2000" value="${esc(i.notes)}" placeholder="Carico moderato, tecnica pulita"></label>`,
    ok, (f) => sanitizeExercise({ name: f.name.value, sets: f.sets.value, reps: f.reps.value, notes: f.notes.value }));
}

/** Piano nuovo: { title, weeks, days[] } */
export function newPlanForm() {
  return formSheet('Nuovo piano', `
    <label class="field"><span class="field-label">Nome del piano</span>
      <input name="title" maxlength="120" placeholder="Piano corsa – Mese 2" required autofocus></label>
    <label class="field narrow"><span class="field-label">Settimane</span>
      <input name="weeks" type="number" inputmode="numeric" min="1" max="52" value="4"></label>
    <fieldset class="field days-pick"><legend class="field-label">Giorni di allenamento</legend>
      <div class="chip-row">
        ${DAY_SHORT.map((d, i) => `<label class="day-chip"><input type="checkbox" name="days" value="${i}" ${[0, 2, 4].includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}
      </div>
      <p class="hint mute">Creo una seduta per ogni giorno scelto in ogni settimana: poi scrivi tipo e allenamento. Nessun giorno = piano vuoto.</p>
    </fieldset>`,
    'Crea piano', (f) => {
      const title = f.title.value.trim();
      if (!title) return { error: 'Dai un nome al piano.' };
      const weeks = parseInt(f.weeks.value, 10);
      if (!Number.isFinite(weeks) || weeks < 1 || weeks > 52) return { error: 'Le settimane vanno da 1 a 52.' };
      const days = [...f.querySelectorAll('input[name="days"]:checked')].map(x => +x.value);
      return { value: { title, weeks, days } };
    });
}
