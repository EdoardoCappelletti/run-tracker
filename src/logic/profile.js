// profile.js — profilo utente (logica pura): campi, controlli, valori derivati.
// Salvato nel record nascosto delle impostazioni (kind: 'settings') sotto `profile/…`, così si sincronizza
// e funziona offline come il resto. Tutto facoltativo. I campi sono scelti per l'assistente dei piani su misura:
// livello, quanto riesci a correre, km attuali, obiettivo, giorni e tempo disponibili, dove ti alleni, limitazioni.
import { settingsPlanId, settingsWrite, todayIso } from './planStats.js';

export const SEXES = [
  { id: 'f', label: 'Donna' },
  { id: 'm', label: 'Uomo' },
  { id: 'x', label: 'Preferisco non dirlo' },
];
export const LEVELS = [
  { id: 'beginner', label: 'Principiante', desc: 'Non corro, o ho appena iniziato' },
  { id: 'intermediate', label: 'Intermedio', desc: 'Corro 20–30 minuti di fila senza problemi' },
  { id: 'advanced', label: 'Avanzato', desc: 'Corro con regolarità, anche oltre i 10 km' },
];
/** "Riesci a correre senza fermarti per…" (minuti; 0 = non ancora). */
export const NONSTOP = [0, 5, 10, 20, 30, 45, 60, 90];
export const nonstopLabel = (m) => (m === 0 ? 'Non ancora' : m >= 90 ? '90 min o più' : `${m} min`);
export const GOALS = [
  { id: 'start', label: 'Iniziare a correre' },
  { id: 'fitness', label: 'Stare in forma' },
  { id: 'weight', label: 'Perdere peso' },
  { id: '5k', label: 'Correre 5 km' },
  { id: '10k', label: 'Correre 10 km' },
  { id: 'half', label: 'Mezza maratona' },
  { id: 'marathon', label: 'Maratona' },
  { id: 'faster', label: 'Migliorare i tempi' },
];
export const SESSION_MINUTES = [20, 30, 45, 60, 90];
export const PLACES = [
  { id: 'road', label: 'Strada o parco' },
  { id: 'treadmill', label: 'Tapis roulant' },
  { id: 'track', label: 'Pista' },
  { id: 'trail', label: 'Sentieri' },
  { id: 'gym', label: 'Palestra' },
];
export const WEEK_DAYS = [
  { id: 'lun', label: 'Lun' }, { id: 'mar', label: 'Mar' }, { id: 'mer', label: 'Mer' }, { id: 'gio', label: 'Gio' },
  { id: 'ven', label: 'Ven' }, { id: 'sab', label: 'Sab' }, { id: 'dom', label: 'Dom' },
];

const ids = (list) => list.map(x => x.id);

/** Profilo salvato (oggetto, anche vuoto). */
export function getProfile(plans) {
  const p = plans?.[settingsPlanId(plans)]?.profile;
  return p && typeof p === 'object' ? p : {};
}

/** Lista separata da virgole ("lun,mer") ↔ array, tenendo solo i valori ammessi e nel loro ordine. */
export const listOf = (s, allowed) => { const v = String(s || '').split(','); return allowed.filter(a => v.includes(a)); };
export const joinList = (arr, allowed) => allowed.filter(a => arr.includes(a)).join(',');

const num = (raw) => {
  const s = String(raw ?? '').trim().replace(/\s|cm|kg|km/gi, '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

/** "25:30" o "25" (minuti) → secondi; null se vuoto, NaN se non valido. */
export function parseTime(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,3})(?:[:.,'](\d{1,2}))?$/);
  if (!m) return NaN;
  const sec = +(m[2] || 0);
  if (sec >= 60) return NaN;
  return +m[1] * 60 + sec;
}
export const formatTime = (sec) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : '');

/**
 * Valore da salvare per un campo, dal testo scritto o dalla scelta: { value } (null = togli) oppure { error }.
 * today serve per controllare la data di nascita.
 */
export function parseProfileField(key, raw, today = todayIso()) {
  const text = String(raw ?? '').trim();
  switch (key) {
    case 'firstName': case 'lastName':
      return { value: text ? text.slice(0, 40) : null };
    case 'birthDate': {
      if (!text) return { value: null };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return { error: 'Data non valida' };
      const y = +text.slice(0, 4), max = +today.slice(0, 4) - 5;
      if (y < 1900 || y > max || text > today) return { error: 'Controlla la data di nascita' };
      return { value: text };
    }
    case 'height': {
      const n = num(text);
      if (n == null) return { value: null };
      if (!(n >= 100 && n <= 250)) return { error: 'Scrivi l’altezza in cm, es. 175' };
      return { value: Math.round(n) };
    }
    case 'weight': {
      const n = num(text);
      if (n == null) return { value: null };
      if (!(n >= 25 && n <= 300)) return { error: 'Scrivi il peso in kg, es. 70,5' };
      return { value: Math.round(n * 10) / 10 };
    }
    case 'weeklyKm': {
      const n = num(text);
      if (n == null) return { value: null };
      if (!(n >= 0 && n <= 300)) return { error: 'Tra 0 e 300 km' };
      return { value: Math.round(n * 10) / 10 };
    }
    case 'time5k': {
      const s = parseTime(text);
      if (s == null) return { value: null };
      if (!(s >= 600 && s <= 5400)) return { error: 'Scrivi il tempo come 28:30 (tra 10 e 90 minuti)' };
      return { value: s };
    }
    case 'injuries':
      return { value: text ? text.slice(0, 500) : null };
    case 'sex': return { value: ids(SEXES).includes(text) ? text : null };
    case 'level': return { value: ids(LEVELS).includes(text) ? text : null };
    case 'goal': return { value: ids(GOALS).includes(text) ? text : null };
    case 'nonstop': { const n = text === '' ? null : Number(text); return { value: NONSTOP.includes(n) ? n : null }; }
    case 'sessionMin': { const n = text === '' ? null : Number(text); return { value: SESSION_MINUTES.includes(n) ? n : null }; }
    case 'days': { const v = joinList(text.split(','), ids(WEEK_DAYS)); return { value: v || null }; }
    case 'places': { const v = joinList(text.split(','), ids(PLACES)); return { value: v || null }; }
    case 'strength': return { value: text === 'true' ? true : text === 'false' ? false : null };
    default: return { error: 'Campo sconosciuto' };
  }
}

/** Scrittura nel record impostazioni: { create } o { planId, updates } (vedi settingsWrite). */
export function profileWrite(plans, fields, now = Date.now()) {
  const u = {};
  for (const [k, v] of Object.entries(fields)) u[`profile/${k}`] = v;
  u['profile/updatedAt'] = now;
  return settingsWrite(plans, u);
}

/** Età in anni compiuti, o null. */
export function ageFrom(birthDate, today = todayIso()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate || '')) return null;
  let a = +today.slice(0, 4) - +birthDate.slice(0, 4);
  if (today.slice(5) < birthDate.slice(5)) a--;
  return a >= 0 ? a : null;
}

/** Passo medio (secondi al km) dal tempo sui 5 km. */
export const pace5k = (sec) => (sec ? Math.round(sec / 5) : null);

/** Nome da mostrare: nome e cognome del profilo, altrimenti quello dell'account. */
export function displayName(profile, user) {
  const n = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ').trim();
  return n || user?.name || 'Il mio profilo';
}

/** Iniziali per l'avatar ("Edoardo Cappelletti" → "EC"; email → prima lettera). */
export function initials(name) {
  const parts = String(name || '').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  const s = parts.length >= 2 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] || '?').slice(0, 1);
  return s.toUpperCase();
}

/** Campi che contano per "profilo completo" (quelli utili ai piani su misura). */
export const KEY_FIELDS = ['firstName', 'birthDate', 'sex', 'height', 'weight', 'level', 'nonstop', 'goal', 'days', 'sessionMin'];

/** Completezza 0–100 e campi mancanti. */
export function profileCompleteness(profile) {
  const missing = KEY_FIELDS.filter(k => profile?.[k] == null || profile[k] === '');
  return { pct: Math.round((KEY_FIELDS.length - missing.length) / KEY_FIELDS.length * 100), missing };
}
