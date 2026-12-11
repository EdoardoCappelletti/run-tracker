// importPlan.js — dal file .csv al piano salvato: lettura, anteprima con titolo modificabile, conferma.
import { parsePlan, planToRecord } from '../logic/csvPlan.js';
import { typeTone } from '../logic/planStats.js';
import { openCustom } from '../ui/dialogs.js';
import { readTextFile, toast, esc } from '../utils/dom.js';
import { state } from '../utils/state.js';

export const EXAMPLE_URL = 'data/esempi/piano-corsa-mese-1.csv';

/** Apre il file, mostra l'anteprima, salva. Ritorna l'id del nuovo piano o null. */
export async function importFile(file) {
  if (!file) return null;
  if (!/\.(csv|tsv|txt)$/i.test(file.name) && !/csv|text/.test(file.type)) {
    toast('Serve un file .csv (da Excel: File → Salva come → CSV UTF-8)', 'error');
    return null;
  }
  if (file.size > 1024 * 1024) { toast('File troppo grande (massimo 1 MB)', 'error'); return null; }
  return importText(await readTextFile(file), file.name);
}

export async function importExample() {
  const res = await fetch(EXAMPLE_URL);
  if (!res.ok) { toast('Piano di esempio non disponibile', 'error'); return null; }
  return importText(await res.text(), 'Piano corsa – Mese 1.csv');
}

export async function importText(text, fileName) {
  let parsed;
  try { parsed = parsePlan(text, fileName); }
  catch (err) { await showError(fileName, err.message); return null; }

  const title = await preview(parsed, fileName);
  if (!title) return null;
  parsed.title = title;
  const record = planToRecord(parsed);
  record.source = String(fileName).slice(0, 160);
  try {
    const id = await state.store.createPlan(record);
    toast('Piano importato', 'ok');
    return id;
  } catch (err) {
    console.error(err);
    toast('Salvataggio non riuscito: ' + (err.message || err), 'error');
    return null;
  }
}

function showError(fileName, message) {
  return openCustom((body, done) => {
    body.innerHTML = `
      <h2 class="sheet-title">Questo file non sembra un piano</h2>
      <p class="sheet-msg"><strong>${esc(fileName)}</strong></p>
      <p class="sheet-msg">${esc(message)}</p>
      <p class="sheet-msg mute">Scarica il modello dalla home per vedere il formato atteso.</p>
      <div class="sheet-actions"><button class="btn primary" type="button">Ho capito</button></div>`;
    body.querySelector('button').onclick = () => done(true);
  });
}

function preview(parsed, fileName) {
  return openCustom((body, done) => {
    const weeks = new Set(parsed.sessions.map(s => s.week)).size;
    const types = [...new Set(parsed.sessions.map(s => s.type).filter(Boolean))];
    const doneCount = parsed.sessions.filter(s => s.done).length;
    body.innerHTML = `
      <h2 class="sheet-title">Importa piano</h2>
      <p class="sheet-msg mute">${esc(fileName)}</p>
      <form class="sheet-form">
        <label class="field"><span class="field-label">Nome del piano</span>
          <input name="title" required maxlength="120" value="${esc(parsed.title)}" autofocus></label>
        <dl class="import-facts">
          <div><dt>Settimane</dt><dd>${weeks}</dd></div>
          <div><dt>Attività</dt><dd>${parsed.sessions.length}</dd></div>
          <div><dt>Già fatte</dt><dd>${doneCount}</dd></div>
          <div><dt>Esercizi</dt><dd>${parsed.exercises.length}</dd></div>
        </dl>
        ${types.length ? `<div class="chip-row">${types.map(t => `<span class="type-chip tone-${typeTone(t)}">${esc(t)}</span>`).join('')}</div>` : ''}
        ${parsed.info.length ? `<ul class="import-info">${parsed.info.map(i => `<li><strong>${esc(i.label)}</strong> ${esc(i.value)}</li>`).join('')}</ul>` : ''}
        <div class="import-sample">
          ${parsed.sessions.slice(0, 4).map(s => `<div class="sample-row"><span class="mute">S${esc(s.week)} · ${esc(s.day)}</span> ${esc(s.workout)}</div>`).join('')}
          ${parsed.sessions.length > 4 ? `<div class="sample-row mute">… e altre ${parsed.sessions.length - 4}</div>` : ''}
        </div>
        ${parsed.warnings.length ? `<details class="import-warn"><summary>${parsed.warnings.length} avvis${parsed.warnings.length === 1 ? 'o' : 'i'}</summary><ul>${parsed.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}
        <div class="sheet-actions">
          <button class="btn ghost" type="button" data-act="cancel">Annulla</button>
          <button class="btn primary" type="submit">Importa</button>
        </div>
      </form>`;
    const form = body.querySelector('form');
    body.querySelector('[data-act="cancel"]').onclick = () => done(null);
    form.onsubmit = (e) => {
      e.preventDefault();
      const t = form.title.value.trim();
      if (t) done(t);
    };
  });
}
