// share.js — PURO: condivisione di un piano con un link (es. su WhatsApp).
// Nel link va solo la struttura del piano (settimane, attività, promemoria, esercizi): fatto/saltata, date,
// fatica, km, durata e note restano privati. Chi apre il link riceve una copia nuova, tutta da fare.
import { sortedList, sessionsInOrder, LIMITS } from './csvPlan.js';
import { sanitizeSession, sanitizeInfo, sanitizeExercise } from './planEdit.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const MAX_SESSIONS = 500, MAX_ITEMS = 100;

/** Id del link: 14 caratteri casuali (~83 bit), non indovinabile. */
export function newShareId(bytes = crypto.getRandomValues(new Uint8Array(14))) {
  return Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join('');
}

export const isShareId = (id) => /^[A-Za-z0-9]{10,40}$/.test(String(id ?? ''));

export const shareUrl = (origin, id) => `${String(origin).replace(/\/+$/, '')}/#/condividi/${id}`;

/** "#/condividi/AbC…" → id (o null) */
export function shareIdFromHash(hash) {
  const m = /^#\/condividi\/([^/?#]+)/.exec(String(hash || ''));
  return m && isShareId(decodeURIComponent(m[1])) ? decodeURIComponent(m[1]) : null;
}

/** Nome da mostrare all'amico: solo il nome scelto (mai l'email). */
export function senderName(user) {
  const n = String(user?.name ?? '').trim();
  if (!n || n.includes('@')) return '';
  return n.split(/\s+/)[0].slice(0, 40);
}

/** Piano → contenuto pubblico del link (senza progressi né dati personali). */
export function shareRecord(plan, from = '') {
  const sessions = {}, info = {}, exercises = {};
  sessionsInOrder(plan?.sessions).slice(0, MAX_SESSIONS).forEach((s, i) => {
    sessions['s' + String(i).padStart(3, '0')] = { order: i, week: s.week ?? 1, day: s.day ?? '', type: s.type ?? '', workout: s.workout ?? '' };
  });
  sortedList(plan?.info).slice(0, MAX_ITEMS).forEach((it, i) => { info['i' + String(i).padStart(3, '0')] = { order: i, label: it.label ?? '', value: it.value ?? '' }; });
  sortedList(plan?.exercises).slice(0, MAX_ITEMS).forEach((e, i) => {
    exercises['e' + String(i).padStart(3, '0')] = { order: i, name: e.name ?? '', sets: e.sets ?? '', reps: e.reps ?? '', notes: e.notes ?? '' };
  });
  const rec = { title: String(plan?.title || 'Piano').slice(0, LIMITS.title), plan: { sessions } };
  if (from) rec.from = from;
  if (Object.keys(info).length) rec.plan.info = info;
  if (Object.keys(exercises).length) rec.plan.exercises = exercises;
  return rec;
}

/** Riepilogo per l'anteprima: { title, from, weeks, sessions } */
export function shareSummary(share) {
  const list = sortedList(share?.plan?.sessions);
  return {
    title: String(share?.title || 'Piano'),
    from: String(share?.from || ''),
    weeks: new Set(list.map(s => s.week ?? 1)).size,
    sessions: list.length,
  };
}

/**
 * Contenuto del link (che chiunque potrebbe aver scritto) → piano nuovo da salvare, ripulito e tutto da fare.
 * Ritorna null se non c'è niente di valido.
 */
export function planFromShare(share, now = Date.now()) {
  if (!share || typeof share !== 'object' || !share.plan || typeof share.plan !== 'object') return null;
  const title = String(share.title ?? '').trim().slice(0, LIMITS.title) || 'Piano condiviso';
  const rec = { title, createdAt: now, updatedAt: now, source: 'condiviso', sessions: {} };
  let i = 0;
  const raw = share.plan.sessions && typeof share.plan.sessions === 'object' ? share.plan.sessions : {};
  for (const s of sessionsInOrder(Object.fromEntries(Object.entries(raw).filter(([, v]) => v && typeof v === 'object'))).slice(0, MAX_SESSIONS)) {
    const v = sanitizeSession({ week: s?.week, day: s?.day, type: s?.type, workout: s?.workout });
    if (v.error) continue;
    rec.sessions['s' + String(i).padStart(3, '0')] = { order: i, ...v.value, done: false };
    i++;
  }
  const info = {}, ex = {};
  let k = 0;
  for (const it of sortedList(share.plan.info).slice(0, MAX_ITEMS)) {
    const v = sanitizeInfo(it || {});
    if (!v.error) { info['i' + String(k).padStart(3, '0')] = { order: k, ...v.value }; k++; }
  }
  k = 0;
  for (const e of sortedList(share.plan.exercises).slice(0, MAX_ITEMS)) {
    const v = sanitizeExercise(e || {});
    if (!v.error) { ex['e' + String(k).padStart(3, '0')] = { order: k, ...v.value }; k++; }
  }
  if (Object.keys(info).length) rec.info = info;
  if (Object.keys(ex).length) rec.exercises = ex;
  if (!i && !Object.keys(info).length && !Object.keys(ex).length) return null;
  return rec;
}

/** Testo del messaggio (WhatsApp o condivisione del telefono). */
export function shareMessage(title, url) {
  return `Ti condivido il mio piano di allenamento “${title}” su Run Tracker: aprilo qui per aggiungerlo ai tuoi piani 👉 ${url}`;
}
