// planForms.js — fogli per creare/modificare: piano nuovo, attività, promemoria, esercizio.
// Ritornano i valori già validati (logic/planEdit.js) oppure null se si annulla.
import { openCustom } from './dialogs.js';
import { esc, icon } from '../utils/dom.js';
import { DAYS, DAY_SHORT, MAX_WEEK, sanitizeSession, sanitizeInfo, sanitizeExercise } from '../logic/planEdit.js';
import { TEMPLATES, LEVELS, findTemplate } from '../logic/templates.js';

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

/** Attività: { week, day, type, workout } */
export function sessionForm({ title = 'Nuova attività', ok = 'Aggiungi', initial = {}, types = [] } = {}) {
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
      <p class="hint mute">Creo un’attività per ogni giorno scelto in ogni settimana: poi scrivi tipo e allenamento. Nessun giorno = piano vuoto.</p>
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

/**
 * Scelta iniziale di "Nuovo piano". Ritorna 'manual' | 'example' | null.
 * "Importa .csv" chiama pickFile() nel clic stesso (gesto dell'utente) e chiude; "Scarica modello" è un link download.
 */
export function newPlanChooser({ pickFile, start = 'main' }) {
  return openCustom((body, done) => {
    const main = () => {
      body.innerHTML = `
        <div class="sheet-head">
          <h2 class="sheet-title">Nuovo piano</h2>
          <button class="icon-btn info-btn" type="button" data-x="info" aria-label="Informazioni sul file .csv" title="Informazioni sul file .csv">${icon('info')}</button>
        </div>
        <div class="choice-list">
          <button class="choice featured" type="button" data-x="recommended">
            <span class="choice-ic">${icon('trophy')}</span>
            <span class="choice-text"><strong>Piani consigliati</strong><span>Pronti da usare: dal primo passo alla mezza maratona, e per restare in forma.</span></span>
            ${icon('chevron', 'choice-go')}
          </button>
          <button class="choice" type="button" data-x="manual">
            <span class="choice-ic">${icon('edit')}</span>
            <span class="choice-text"><strong>Manuale</strong><span>Scegli settimane e giorni, poi scrivi le attività.</span></span>
            ${icon('chevron', 'choice-go')}
          </button>
          <button class="choice" type="button" data-x="import">
            <span class="choice-ic">${icon('upload')}</span>
            <span class="choice-text"><strong>Importa .csv</strong><span>Da Excel, Numbers o Google Fogli, con anteprima prima di salvare.</span></span>
            ${icon('chevron', 'choice-go')}
          </button>
          <a class="choice" href="data/esempi/modello-piano.csv" download="modello-piano.csv" data-x="template">
            <span class="choice-ic">${icon('download')}</span>
            <span class="choice-text"><strong>Scarica modello .csv</strong><span>Un file già impostato da compilare e poi importare.</span></span>
            ${icon('chevron', 'choice-go')}
          </a>
        </div>
        <div class="sheet-actions"><button class="btn ghost" type="button" data-x="cancel">Annulla</button></div>`;
      body.querySelector('[data-x="recommended"]').onclick = () => recommended();
      body.querySelector('[data-x="manual"]').onclick = () => done('manual');
      body.querySelector('[data-x="import"]').onclick = () => { pickFile(); done(null); };
      body.querySelector('[data-x="template"]').onclick = () => setTimeout(() => done(null), 0);   // il download parte, poi si chiude
      body.querySelector('[data-x="info"]').onclick = info;
      body.querySelector('[data-x="cancel"]').onclick = () => done(null);
      body.querySelector('[data-x="recommended"]').focus();
    };
    const meta = (t) => `${t.weeks} settimane · ${t.perWeek} a settimana · ${t.minutes}`;
    // elenco dei piani consigliati, per livello
    const recommended = (focusId) => {
      body.innerHTML = `
        <div class="sheet-head">
          <button class="icon-btn" type="button" data-x="back" aria-label="Indietro">${icon('back')}</button>
          <h2 class="sheet-title">Piani consigliati</h2>
        </div>
        <p class="mute tpl-lead">Scegli in base a quello che riesci a fare oggi. Potrai modificare il piano come vuoi.</p>
        ${LEVELS.map(level => `
          <h3 class="tpl-level lvl-${esc(level.toLowerCase())}">${esc(level)}</h3>
          <div class="choice-list">${TEMPLATES.filter(t => t.level === level).map(t => `
            <button class="choice tpl" type="button" data-tpl="${esc(t.id)}">
              <span class="choice-text"><strong>${esc(t.title)}</strong>
                <span class="tpl-meta">${esc(meta(t))}</span>
                <span>${esc(t.desc)}</span></span>
              ${icon('chevron', 'choice-go')}
            </button>`).join('')}
          </div>`).join('')}`;
      body.querySelector('[data-x="back"]').onclick = main;
      body.querySelectorAll('[data-tpl]').forEach(b => { b.onclick = () => detail(b.dataset.tpl); });
      (focusId ? body.querySelector(`[data-tpl="${CSS.escape(focusId)}"]`) : body.querySelector('[data-x="back"]'))?.focus();
    };
    // dettaglio: per chi è, settimane, promemoria → "Usa questo piano"
    const detail = (id) => {
      const t = findTemplate(id);
      if (!t) return recommended();
      const weeks = [...new Set(t.sessions.map(s => s.week))];
      const weekHtml = (w) => `<li><span class="tpl-w">Sett. ${w}</span><ul>${t.sessions.filter(s => s.week === w).map(s => `
        <li><span class="tpl-day">${esc(s.day.slice(0, 3))}</span> ${esc(s.workout)}${s.type === 'Opzionale' ? ' <em class="mute">(facoltativa)</em>' : ''}</li>`).join('')}</ul></li>`;
      body.innerHTML = `
        <div class="sheet-head">
          <button class="icon-btn" type="button" data-x="back" aria-label="Indietro">${icon('back')}</button>
          <h2 class="sheet-title">${esc(t.title)}</h2>
        </div>
        <p class="tpl-tags"><span class="tpl-tag lvl-${esc(t.level.toLowerCase())}">${esc(t.level)}</span><span class="tpl-tag">${t.weeks} settimane</span><span class="tpl-tag">${t.perWeek} a settimana</span><span class="tpl-tag">${esc(t.minutes)}</span></p>
        <p>${esc(t.desc)}</p>
        <p class="tpl-who">${icon('info')} <span>${esc(t.who)}</span></p>
        <ol class="tpl-weeks">${weekHtml(weeks[0])}</ol>
        ${weeks.length > 1 ? `<details class="tpl-more"><summary>Vedi tutte le ${weeks.length} settimane</summary><ol class="tpl-weeks">${weeks.slice(1).map(weekHtml).join('')}</ol></details>` : ''}
        <div class="sheet-actions tpl-actions">
          <button class="btn primary big" type="button" data-x="use">${icon('plus')} Usa questo piano</button>
        </div>`;
      body.querySelector('[data-x="back"]').onclick = () => recommended(id);
      body.querySelector('[data-x="use"]').onclick = () => done({ template: id });
      body.querySelector('[data-x="use"]').focus({ preventScroll: true });
      body.scrollTop = 0;
    };
    const info = () => {
      body.innerHTML = `
        <div class="sheet-head">
          <button class="icon-btn" type="button" data-x="back" aria-label="Indietro">${icon('back')}</button>
          <h2 class="sheet-title">Il file .csv</h2>
        </div>
        <div class="format-body">
          <p>Lo stesso formato dell'Excel “Piano corsa”, salvato come <em>CSV UTF-8</em> (Excel: File → Salva con nome → CSV UTF-8; Google Fogli: File → Scarica → .csv). Virgola o punto e virgola vanno bene.</p>
          <ol>
            <li><strong>Promemoria</strong> (facoltativi): righe <code>Titolo,Testo</code> in cima, es. <code>Ritmo corsa,8-8,5 km/h…</code>.</li>
            <li><strong>Intestazione delle attività</strong>: <code>Sett.,Giorno,Tipo,Allenamento,Fatto,Data,Fatica (1-10),Note</code>. Le colonne si riconoscono dal nome, anche in un altro ordine; obbligatoria solo <code>Allenamento</code>.</li>
            <li><strong>Una riga per attività</strong>. <code>Fatto</code> = TRUE/FALSE (o VERO/FALSO, sì, x) · <code>Data</code> = gg/mm/aaaa · <code>Fatica</code> = 1–10 · <code>Km</code> e <code>Minuti</code> facoltativi (es. 4,2 e 40). <code>Sett.</code> vuota = come la riga sopra.</li>
            <li><strong>Esercizi</strong> (facoltativi): una riga vuota, poi <code>Esercizio,Serie,Ripetizioni,Note</code> e un esercizio per riga.</li>
          </ol>
          <pre class="csv-sample">Ritmo corsa,"8-8,5 km/h, devi riuscire a parlare"

Sett.,Giorno,Tipo,Allenamento,Fatto,Data,Fatica (1-10),Note
1,Lunedì,Corsa,"6 × (2' corsa / 2' camminata)",FALSE,,,
1,Mercoledì,Camminata in salita,"35' al 10%",FALSE,,,

Esercizio,Serie,Ripetizioni,Note
Squat,3,10,</pre>
          <p class="mute">Puoi anche trascinare un file .csv sulla pagina. “Esporta .csv” da un piano produce lo stesso formato, con i progressi.</p>
        </div>
        <div class="sheet-actions">
          <button class="btn ghost wide" type="button" data-x="example">${icon('plus')} Prova il piano di esempio (Piano corsa – Mese 1)</button>
        </div>`;
      body.querySelector('[data-x="back"]').onclick = main;
      body.querySelector('[data-x="example"]').onclick = () => done('example');
      body.querySelector('[data-x="back"]').focus();
    };
    if (start === 'recommended') recommended(); else main();
  }).then(v => v ?? null);
}
