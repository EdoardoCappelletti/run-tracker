// planEdit.js — creazione e modifica manuale dei piani (logica pura).
// Ogni funzione ritorna aggiornamenti per percorso relativo al piano ({"sessions/sX": {...}}, null = cancella),
// lo stesso formato di FirebaseStore.updatePlan e LocalStore.applyPathUpdates.
import { sortedList, sessionsInOrder, LIMITS } from './csvPlan.js';

export const DAYS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
export const DAY_SHORT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
export const DEFAULT_TYPES = ['Corsa', 'Corsa + pesi', 'Camminata in salita', 'Pesi', 'Test', 'Opzionale'];
export const MAX_WEEK = 99;

const clip = (s, n) => String(s ?? '').trim().slice(0, n);

/** Id nuovo e ordinabile per nascita: prefisso + tempo + caso (mai uguale a quelli dell'import: sNNN). */
export function newId(prefix = 's', now = Date.now(), rnd = Math.random) {
  return prefix + now.toString(36) + rnd().toString(36).slice(2, 7);
}

function maxOrder(obj) {
  const list = sortedList(obj);
  return list.length ? Math.max(...list.map(x => x.order ?? 0)) : -1;
}

export function weekNumbers(plan) {
  return [...new Set(sortedList(plan?.sessions).map(s => s.week ?? 1))].sort((a, b) => a - b);
}

export function nextWeekNumber(plan) {
  const w = weekNumbers(plan);
  return Math.min(w.length ? w[w.length - 1] + 1 : 1, MAX_WEEK);
}

/** Tipi già usati nel piano, poi quelli predefiniti (senza doppioni, ignorando maiuscole). */
export function typeSuggestions(plan) {
  const seen = new Set(), out = [];
  for (const t of [...sortedList(plan?.sessions).map(s => s.type), ...DEFAULT_TYPES]) {
    const k = String(t ?? '').trim().toLowerCase();
    if (k && !seen.has(k)) { seen.add(k); out.push(String(t).trim()); }
  }
  return out;
}

// ── validazione ─────────────────────────────────────────────────

/** Campi del modulo attività → { value } oppure { error } */
export function sanitizeSession(f) {
  const week = parseInt(f?.week, 10);
  if (!Number.isFinite(week) || week < 1 || week > MAX_WEEK) return { error: `La settimana deve essere un numero da 1 a ${MAX_WEEK}.` };
  const day = clip(f.day, 40), type = clip(f.type, 60), workout = clip(f.workout, LIMITS.text);
  if (!day && !workout) return { error: 'Scrivi almeno il giorno o l\'allenamento.' };
  return { value: { week, day, type, workout } };
}

export function sanitizeInfo(f) {
  const label = clip(f?.label, 80), value = clip(f?.value, LIMITS.text);
  if (!label || !value) return { error: 'Servono sia il titolo sia il testo.' };
  return { value: { label, value } };
}

export function sanitizeExercise(f) {
  const name = clip(f?.name, 120);
  if (!name) return { error: 'Scrivi il nome dell\'esercizio.' };
  return { value: { name, sets: clip(f.sets, 40), reps: clip(f.reps, 60), notes: clip(f.notes, LIMITS.text) } };
}

// ── piano nuovo ─────────────────────────────────────────────────

/**
 * Piano nuovo: weeks settimane × i giorni scelti (indici 0–6 di DAYS), attività con allenamento da scrivere.
 * Con days vuoto il piano nasce senza attività.
 */
export function emptyPlanRecord({ title, weeks = 4, days = [], now = Date.now() } = {}) {
  const t = clip(title, LIMITS.title) || 'Nuovo piano';
  const nWeeks = Math.min(Math.max(parseInt(weeks, 10) || 1, 1), 52);
  const dayIdx = [...new Set(days.map(Number))].filter(d => d >= 0 && d < 7).sort((a, b) => a - b);
  const rec = { title: t, createdAt: now, updatedAt: now };
  if (dayIdx.length) {
    rec.sessions = {};
    let i = 0;
    for (let w = 1; w <= nWeeks; w++) {
      for (const d of dayIdx) {
        rec.sessions['s' + String(i).padStart(3, '0')] = { order: i, week: w, day: DAYS[d], type: '', workout: '', done: false };
        i++;
      }
    }
  }
  return rec;
}

/** Copia del piano con i progressi azzerati (stesse attività, promemoria, esercizi). */
export function duplicatePlanRecord(plan, title, now = Date.now()) {
  const rec = { title: clip(title, LIMITS.title) || 'Copia', createdAt: now, updatedAt: now };
  if (plan.info) rec.info = structuredClone(plan.info);
  if (plan.exercises) rec.exercises = structuredClone(plan.exercises);
  if (plan.sessions) {
    rec.sessions = {};
    for (const s of sortedList(plan.sessions)) {
      rec.sessions[s.id] = { order: s.order ?? 0, week: s.week ?? 1, day: s.day ?? '', type: s.type ?? '', workout: s.workout ?? '', done: false };
    }
  }
  return rec;
}

// ── attività ──────────────────────────────────────────────────────

export function addSessionUpdates(plan, value, id = newId('s')) {
  return { [`sessions/${id}`]: { ...value, order: maxOrder(plan?.sessions) + 1, done: false } };
}

export function editSessionUpdates(id, value) {
  const u = {};
  for (const k of ['week', 'day', 'type', 'workout']) u[`sessions/${id}/${k}`] = value[k];
  return u;
}

export function deleteSessionUpdates(id) { return { [`sessions/${id}`]: null }; }

/** Sposta un’attività su (-1) o giù (+1) dentro la sua settimana: scambia gli order. {} se è già in fondo/cima. */
export function moveSessionUpdates(plan, id, dir) {
  const s = plan?.sessions?.[id];
  if (!s) return {};
  const same = sortedList(plan.sessions).filter(x => (x.week ?? 1) === (s.week ?? 1));
  const i = same.findIndex(x => x.id === id), j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= same.length) return {};
  const a = same[i], b = same[j];
  let oa = a.order ?? 0, ob = b.order ?? 0;
  if (oa === ob) ob = oa + (dir < 0 ? -0.5 : 0.5);   // order uguali (dati vecchi): si separano
  return { [`sessions/${a.id}/order`]: ob, [`sessions/${b.id}/order`]: oa };
}

/** Copia la settimana in una nuova settimana in fondo (attività da fare, senza data/fatica/note). */
export function duplicateWeekUpdates(plan, week, makeId = () => newId('s')) {
  const src = sortedList(plan?.sessions).filter(s => (s.week ?? 1) === week);
  if (!src.length) return {};
  const target = nextWeekNumber(plan);
  let order = maxOrder(plan.sessions);
  const u = {};
  for (const s of src) {
    u[`sessions/${makeId()}`] = { order: ++order, week: target, day: s.day ?? '', type: s.type ?? '', workout: s.workout ?? '', done: false };
  }
  return u;
}

/**
 * "Ripeti questa settimana": la copia (senza progressi) diventa la settimana week+1 e quelle dopo
 * scalano di uno. Rinumera `order` di tutte le attività così l'ordine resta settimana per settimana.
 * Ritorna { updates, undo, newWeek } oppure { error }.
 */
export function repeatWeekUpdates(plan, week, makeId = () => newId('s')) {
  const list = sessionsInOrder(plan?.sessions);
  const src = list.filter(s => (s.week ?? 1) === week);
  if (!src.length) return { error: 'Settimana vuota' };
  const maxWeek = Math.max(...list.map(s => s.week ?? 1));
  if (maxWeek + 1 > MAX_WEEK) return { error: `Il piano arriva già alla settimana ${MAX_WEEK}` };
  const updates = {}, undo = {};
  let order = 0, inserted = false;
  const place = (s, newWeek) => {
    const o = order++;
    if ((s.week ?? 1) !== newWeek) { updates[`sessions/${s.id}/week`] = newWeek; undo[`sessions/${s.id}/week`] = s.week ?? 1; }
    if ((s.order ?? 0) !== o) { updates[`sessions/${s.id}/order`] = o; undo[`sessions/${s.id}/order`] = s.order ?? 0; }
  };
  const insertCopies = () => {
    for (const s of src) {
      const id = makeId();
      updates[`sessions/${id}`] = { order: order++, week: week + 1, day: s.day ?? '', type: s.type ?? '', workout: s.workout ?? '', done: false };
      undo[`sessions/${id}`] = null;
    }
    inserted = true;
  };
  for (const s of list) {
    const w = s.week ?? 1;
    if (!inserted && w > week) insertCopies();
    place(s, w > week ? w + 1 : w);
  }
  if (!inserted) insertCopies();
  return { updates, undo, newWeek: week + 1 };
}

export function deleteWeekUpdates(plan, week) {
  const u = {};
  for (const s of sortedList(plan?.sessions)) if ((s.week ?? 1) === week) u[`sessions/${s.id}`] = null;
  return u;
}

// ── promemoria ed esercizi (liste semplici con order) ───────────

export function addItemUpdates(plan, collection, value, id = newId(collection === 'info' ? 'i' : 'e')) {
  return { [`${collection}/${id}`]: { ...value, order: maxOrder(plan?.[collection]) + 1 } };
}

export function editItemUpdates(collection, id, value) {
  const u = {};
  for (const [k, v] of Object.entries(value)) u[`${collection}/${id}/${k}`] = v;
  return u;
}

export function deleteItemUpdates(collection, id) { return { [`${collection}/${id}`]: null }; }

/** Nome del piano successivo: aumenta l'ultimo numero ("Mese 1" → "Mese 2"), altrimenti aggiunge " – 2". */
export function nextPlanTitle(title) {
  const t = String(title || '').trim() || 'Piano';
  const m = t.match(/^(.*?)(\d+)(\D*)$/);
  const out = m ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : `${t} – 2`;
  return clip(out, LIMITS.title);
}

// ── sposta un'attività a un altro giorno ─────────────────────────

const dayIndex = (d) => {
  const k = String(d ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 3);
  return ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].indexOf(k);
};

/**
 * Sposta l'attività `id` al giorno `day` (es. "Martedì") nella stessa settimana e la rimette in ordine
 * tra le altre della settimana (prima di quella col primo giorno successivo). Riusa gli `order` della settimana.
 * Ritorna { updates, back } (back = aggiornamenti per "Annulla"); updates vuoto se non cambia nulla.
 */
export function moveToDayUpdates(plan, id, day) {
  const s = plan?.sessions?.[id];
  if (!s || !day) return { updates: {}, back: {} };
  const week = s.week ?? 1;
  const same = sortedList(plan.sessions).filter(x => (x.week ?? 1) === week);
  const orders = same.map(x => x.order ?? 0).sort((a, b) => a - b);
  const rest = same.filter(x => x.id !== id);
  const di = dayIndex(day);
  let at = rest.length;
  if (di >= 0) {
    const j = rest.findIndex(x => dayIndex(x.day) > di);
    if (j >= 0) at = j;
    else {   // nessuno dopo: subito dopo l'ultimo con un giorno riconosciuto ≤ di (gli altri restano dove sono)
      let k = -1; rest.forEach((x, i) => { if (dayIndex(x.day) >= 0) k = i; });
      at = k + 1;
    }
  }
  const list = [...rest.slice(0, at), { ...s, id }, ...rest.slice(at)];
  const updates = {}, back = {};
  if ((s.day || '') !== day) { updates[`sessions/${id}/day`] = day; back[`sessions/${id}/day`] = s.day ?? null; }
  list.forEach((x, i) => {
    const o = orders[i];
    if ((x.order ?? 0) !== o) { updates[`sessions/${x.id}/order`] = o; back[`sessions/${x.id}/order`] = x.order ?? 0; }
  });
  // order uguali (dati vecchi): se l'ordine non basta a separarli, li distanzio
  if (new Set(orders).size !== orders.length) {
    list.forEach((x, i) => { updates[`sessions/${x.id}/order`] = orders[0] + i; back[`sessions/${x.id}/order`] = x.order ?? 0; });
  }
  return { updates, back };
}
