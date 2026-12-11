// csvPlan.js — lettura e scrittura dei piani di allenamento in .csv (logica pura, niente DOM né Firebase).
//
// Formato (lo stesso dell'Excel "Piano corsa – Mese 1" esportato in .csv):
//   1. righe di informazioni "Etichetta,Valore" (facoltative; "Attività fatte" è calcolata e viene ignorata)
//   2. una riga vuota (facoltativa)
//   3. intestazione delle attività: Sett.,Giorno,Tipo,Allenamento,Fatto,Data,Fatica (1-10),Note
//      (le colonne si riconoscono per nome, in qualunque ordine; obbligatoria solo "Allenamento")
//   4. una riga per attività
//   5. (facoltativo) riga vuota + intestazione Esercizio,Serie,Ripetizioni,Note + una riga per esercizio
// Separatore: virgola, punto e virgola o tabulazione (rilevato da solo). Codifica UTF-8, con o senza BOM.

const COLUMN_ALIASES = {
  week:    ['sett', 'settimana', 'week', 'sett.', 'sett'],
  day:     ['giorno', 'day', 'giorni'],
  type:    ['tipo', 'type', 'categoria'],
  workout: ['allenamento', 'workout', 'seduta', 'attivita', 'descrizione', 'esercizi'],
  done:    ['fatto', 'done', 'completato', 'completata', 'fatta'],
  date:    ['data', 'date', 'giorno fatto'],
  fatigue: ['fatica', 'rpe', 'sforzo', 'fatigue'],
  distance: ['km', 'distanza', 'distance', 'chilometri'],
  duration: ['minuti', 'min', 'durata', 'duration', 'tempo'],
  notes:   ['note', 'notes', 'commento', 'commenti'],
};

const EXERCISE_ALIASES = {
  name:  ['esercizio', 'exercise', 'nome'],
  sets:  ['serie', 'sets'],
  reps:  ['ripetizioni', 'reps', 'rip', 'durata'],
  notes: ['note', 'notes'],
};

export const SESSION_HEADER = ['Sett.', 'Giorno', 'Tipo', 'Allenamento', 'Fatto', 'Data', 'Fatica (1-10)', 'Km', 'Minuti', 'Note'];
export const EXERCISE_HEADER = ['Esercizio', 'Serie', 'Ripetizioni', 'Note'];

export const LIMITS = { sessions: 500, exercises: 100, info: 20, text: 2000, title: 120 };

// ── CSV grezzo ──────────────────────────────────────────────────

export function detectDelimiter(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 15);
  const score = (d) => lines.reduce((n, l) => n + countOutsideQuotes(l, d), 0);
  const cands = [',', ';', '\t'].map(d => [d, score(d)]).sort((a, b) => b[1] - a[1]);
  return cands[0][1] > 0 ? cands[0][0] : ',';
}

function countOutsideQuotes(line, d) {
  let n = 0, q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === d && !q) n++;
  }
  return n;
}

/** Testo CSV → matrice di stringhe. Gestisce virgolette, "" come virgolette, a capo dentro le virgolette, CRLF, BOM. */
export function parseCsv(text, delimiter) {
  text = String(text ?? '').replace(/^﻿/, '');
  const d = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else q = false;
      } else cell += ch;
    } else if (ch === '"') {
      q = true;
    } else if (ch === d) {
      row.push(cell); cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",;\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function toCsv(rows) {
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// ── valori ──────────────────────────────────────────────────────

export function normalizeLabel(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchColumn(label, aliases) {
  const n = normalizeLabel(label);
  if (!n) return null;
  for (const [key, list] of Object.entries(aliases)) {
    if (list.some(a => { const an = normalizeLabel(a); return n === an || n.startsWith(an + ' '); })) return key;
  }
  return null;
}

/** "Saltata" nella colonna Fatto */
export function isSkippedText(v) {
  return ['saltata', 'saltato', 'skip', 'skipped', 'salta'].includes(normalizeLabel(v));
}

export function parseBool(v) {
  const s = normalizeLabel(v);
  return ['true', 'vero', 'si', 'yes', 'x', '1', 'ok', 'fatto', 'fatta'].includes(s) || /[✓✔☑]/.test(String(v ?? ''));
}

/** "05/03/2026", "5-3-26", "2026-03-05" → "2026-03-05"; altro → "" */
export function parseDate(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else {
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    if (!m) return '';
    d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000;
  }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function formatDateIt(iso) {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Distanza in km (accetta "4,2", "4.2 km"); > 0 e ≤ 500, due decimali; vuoto → null; non valido → NaN */
export function parseDistance(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/\s*km$/, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > 500) return NaN;
  return Math.round(n * 100) / 100;
}

/** Durata in minuti interi: "40", "40'", "40 min", "1:05", "1h05", "1 h 5", "1h"; 1–1440; vuoto → null; non valido → NaN */
export function parseDuration(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ');
  if (!s) return null;
  let min;
  let m;
  if ((m = s.match(/^(\d{1,2})\s*[:.h]\s*(\d{1,2})?\s*(min|m)?$/))) min = Number(m[1]) * 60 + Number(m[2] || 0);
  else if ((m = s.match(/^(\d{1,4})(?:[.,]\d+)?\s*(min|minuti|m)?$/))) min = Math.round(Number(s.replace(/[^\d.,]/g, '').replace(',', '.')));
  else return NaN;
  return min >= 1 && min <= 1440 ? min : NaN;
}

/** 4.2 → "4,2" */
export function formatDistance(n) {
  return Number.isFinite(n) ? n.toLocaleString('it-IT', { maximumFractionDigits: 2 }) : '';
}

/** 40 → "40 min", 65 → "1 h 05" */
export function formatDuration(min) {
  if (!Number.isFinite(min)) return '';
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

/** Fatica 1–10 (accetta "7", "7,5", "7/10"); altro → null */
export function parseFatigue(v) {
  const s = String(v ?? '').trim().replace(',', '.').replace(/\s*\/\s*10$/, '');
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 1 || n > 10) return null;
  return Math.round(n * 2) / 2;
}

const clip = (s, n = LIMITS.text) => String(s ?? '').trim().slice(0, n);
const isBlank = (row) => !row || row.every(c => !String(c ?? '').trim());

/** Intestazione della tabella esercizi: c'è "Esercizio" e almeno un'altra colonna nota (Serie, Ripetizioni…) */
function isExerciseHeader(row) {
  const keys = (row || []).map(c => matchColumn(c, EXERCISE_ALIASES));
  return keys.includes('name') && keys.filter(Boolean).length >= 2;
}

/** "Piano corsa – Mese 1 - Piano mese 1.csv" → "Piano corsa – Mese 1" (Google Fogli aggiunge " - <foglio>") */
export function titleFromFileName(name) {
  let t = String(name ?? '').replace(/\.[^.]+$/, '').trim();
  const parts = t.split(' - ');
  if (parts.length > 1 && parts[0].trim()) t = parts.slice(0, -1).join(' - ').trim();
  return clip(t || 'Piano di allenamento', LIMITS.title);
}

// ── piano ───────────────────────────────────────────────────────

/**
 * Testo CSV → { title, info[], sessions[], exercises[], warnings[] }.
 * Lancia un Error con messaggio leggibile se il file non è un piano.
 */
export function parsePlan(text, fileName = '') {
  const rows = parseCsv(text);
  const warnings = [];

  const headerIdx = rows.findIndex(r => {
    const keys = r.map(c => matchColumn(c, COLUMN_ALIASES));
    return keys.includes('workout') && keys.filter(Boolean).length >= 2;
  });
  if (headerIdx < 0) {
    throw new Error('Non trovo la riga di intestazione delle attività: serve almeno una colonna "Allenamento" e un\'altra tra Sett., Giorno, Tipo, Fatto, Data, Fatica, Note.');
  }

  // informazioni sopra l'intestazione
  const info = [];
  for (const r of rows.slice(0, headerIdx)) {
    const label = clip(r[0], 80), value = clip(r.slice(1).filter(c => String(c).trim()).join(', '));
    if (!label || !value) continue;
    if (/^(sedute|attivita) (fatte|completate)$/.test(normalizeLabel(label)) || /^\d+\s*\/\s*\d+$/.test(value)) continue;
    if (info.length < LIMITS.info) info.push({ label, value });
  }

  // colonne
  const cols = {};
  rows[headerIdx].forEach((c, i) => {
    const k = matchColumn(c, COLUMN_ALIASES);
    if (k && cols[k] === undefined) cols[k] = i;
  });
  const get = (r, k) => (cols[k] === undefined ? '' : String(r[cols[k]] ?? '').trim());

  const sessions = [];
  let i = headerIdx + 1, lastWeek = 1;
  for (; i < rows.length; i++) {
    const r = rows[i];
    if (isBlank(r)) {
      // una riga vuota chiude le attività solo se dopo c'è la tabella esercizi o la fine
      const next = rows.slice(i + 1).find(x => !isBlank(x));
      if (!next || isExerciseHeader(next)) break;
      continue;
    }
    if (isExerciseHeader(r)) break;
    const workout = get(r, 'workout'), day = get(r, 'day'), type = get(r, 'type');
    if (!workout && !day && !type) continue;
    const wRaw = get(r, 'week');
    const wNum = parseInt(wRaw, 10);
    const week = Number.isFinite(wNum) && wNum > 0 ? Math.min(wNum, 99) : lastWeek;
    lastWeek = week;
    const fatigueRaw = get(r, 'fatigue');
    const fatigue = parseFatigue(fatigueRaw);
    if (fatigueRaw && fatigue === null) warnings.push(`Riga ${i + 1}: fatica "${fatigueRaw}" ignorata (serve un numero da 1 a 10).`);
    const kmRaw = get(r, 'distance'), minRaw = get(r, 'duration');
    let distance = parseDistance(kmRaw), duration = parseDuration(minRaw);
    if (Number.isNaN(distance)) { warnings.push(`Riga ${i + 1}: distanza "${kmRaw}" ignorata (serve un numero di km).`); distance = null; }
    if (Number.isNaN(duration)) { warnings.push(`Riga ${i + 1}: durata "${minRaw}" ignorata (minuti, es. 40 o 1:05).`); duration = null; }
    const dateRaw = get(r, 'date');
    const date = parseDate(dateRaw);
    if (dateRaw && !date) warnings.push(`Riga ${i + 1}: data "${dateRaw}" non riconosciuta (usa gg/mm/aaaa).`);
    sessions.push({
      week,
      day: clip(day, 40),
      type: clip(type, 60),
      workout: clip(workout),
      done: parseBool(get(r, 'done')),
      ...(isSkippedText(get(r, 'done')) ? { skipped: true } : {}),
      date,
      fatigue,
      ...(distance != null ? { distance } : {}),
      ...(duration != null ? { duration } : {}),
      notes: clip(get(r, 'notes')),
    });
    if (sessions.length >= LIMITS.sessions) { warnings.push(`Importate solo le prime ${LIMITS.sessions} attività.`); break; }
  }
  if (!sessions.length) throw new Error('L\'intestazione c\'è ma non trovo nessuna attività sotto.');

  // tabella esercizi (facoltativa)
  const exercises = [];
  const exIdx = rows.findIndex((r, j) => j >= i && isExerciseHeader(r));
  if (exIdx >= 0) {
    const ec = {};
    rows[exIdx].forEach((c, k) => { const key = matchColumn(c, EXERCISE_ALIASES); if (key && ec[key] === undefined) ec[key] = k; });
    const eg = (r, k) => (ec[k] === undefined ? '' : String(r[ec[k]] ?? '').trim());
    for (const r of rows.slice(exIdx + 1)) {
      if (isBlank(r)) continue;
      const name = eg(r, 'name');
      if (!name) continue;
      exercises.push({ name: clip(name, 120), sets: clip(eg(r, 'sets'), 40), reps: clip(eg(r, 'reps'), 60), notes: clip(eg(r, 'notes')) });
      if (exercises.length >= LIMITS.exercises) break;
    }
  }

  return { title: titleFromFileName(fileName), info, sessions, exercises, warnings };
}

/** Piano (come salvato) → testo CSV rileggibile da parsePlan e apribile in Excel/Numbers/Fogli. */
export function planToCsv(plan) {
  const sessions = sessionsInOrder(plan.sessions);
  const exercises = sortedList(plan.exercises);
  const done = sessions.filter(s => s.done).length;
  const rows = [['Attività fatte', `${done} / ${sessions.length}`]];
  for (const it of sortedList(plan.info)) rows.push([it.label, it.value]);
  rows.push([]);
  rows.push(SESSION_HEADER);
  for (const s of sessions) {
    rows.push([s.week ?? '', s.day ?? '', s.type ?? '', s.workout ?? '', s.done ? 'TRUE' : s.skipped ? 'SALTATA' : 'FALSE',
      formatDateIt(s.date), s.fatigue ?? '', Number.isFinite(s.distance) ? formatDistance(s.distance) : '', s.duration ?? '', s.notes ?? '']);
  }
  if (exercises.length) {
    rows.push([]);
    rows.push(EXERCISE_HEADER);
    for (const e of exercises) rows.push([e.name ?? '', e.sets ?? '', e.reps ?? '', e.notes ?? '']);
  }
  return '﻿' + toCsv(rows);
}

/** Oggetto {id: {order, ...}} oppure array → array ordinato con id */
export function sortedList(obj) {
  if (!obj) return [];
  const arr = Array.isArray(obj) ? obj.map((v, i) => ({ id: String(i), ...v })) : Object.entries(obj).map(([id, v]) => ({ id, ...v }));
  return arr.filter(Boolean).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Attività in ordine di piano: prima la settimana, poi `order` (robusto se un’attività cambia settimana). */
export function sessionsInOrder(sessions) {
  return sortedList(sessions).sort((a, b) => (a.week ?? 1) - (b.week ?? 1) || (a.order ?? 0) - (b.order ?? 0));
}

const pad = (n) => String(n).padStart(3, '0');

/** Risultato di parsePlan → documento da salvare nel database (mappe con chiavi stabili, niente array). */
export function planToRecord(parsed, now = Date.now()) {
  const rec = {
    title: clip(parsed.title, LIMITS.title) || 'Piano di allenamento',
    createdAt: now,
    updatedAt: now,
    info: {}, sessions: {},
  };
  parsed.info.forEach((it, i) => { rec.info['i' + pad(i)] = { order: i, label: it.label, value: it.value }; });
  parsed.sessions.forEach((s, i) => {
    const o = { order: i, week: s.week, day: s.day, type: s.type, workout: s.workout, done: !!s.done };
    if (s.skipped && !s.done) o.skipped = true;
    if (s.date) o.date = s.date;
    if (s.fatigue != null) o.fatigue = s.fatigue;
    if (s.distance != null) o.distance = s.distance;
    if (s.duration != null) o.duration = s.duration;
    if (s.notes) o.notes = s.notes;
    rec.sessions['s' + pad(i)] = o;
  });
  if (parsed.exercises.length) {
    rec.exercises = {};
    parsed.exercises.forEach((e, i) => { rec.exercises['e' + pad(i)] = { order: i, ...e }; });
  }
  return rec;
}

export function exportFileName(title) {
  const base = String(title ?? 'piano').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\- ]+/g, ' ').trim().replace(/\s+/g, '-').toLowerCase() || 'piano';
  return base + '.csv';
}
