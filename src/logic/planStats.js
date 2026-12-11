// planStats.js — conti sul piano (logica pura): avanzamento, settimane, prossima seduta, fatica, colori dei tipi.
import { sortedList, sessionsInOrder, formatDateIt, formatDistance } from './csvPlan.js';

/** Colori dei tipi dell'Excel originale; ogni altro tipo prende un colore fisso dal suo nome. */
const KNOWN_TYPES = [
  [/corsa/, 'run'],
  [/camminat|salita|walk/, 'walk'],
  [/test|gara|prova/, 'test'],
  [/opzional|riposo|scarico|libero/, 'optional'],
  [/pesi|forza|palestra|gym/, 'strength'],
];
const EXTRA_TONES = ['t1', 't2', 't3', 't4'];

export function typeTone(type) {
  const n = String(type ?? '').toLowerCase();
  if (!n.trim()) return 'optional';
  for (const [re, tone] of KNOWN_TYPES) if (re.test(n)) return tone;
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return EXTRA_TONES[h % EXTRA_TONES.length];
}

export function isOptional(s) {
  return /opzional/i.test(s?.type ?? '');
}

/** Seduta chiusa: fatta oppure saltata (la prossima seduta le ignora entrambe). */
export const isClosed = (s) => !!(s?.done || s?.skipped);

export function progress(plan) {
  const list = sortedList(plan?.sessions);
  const done = list.filter(s => s.done).length;
  const skipped = list.filter(s => !s.done && s.skipped).length;
  const required = list.filter(s => !isOptional(s));
  const requiredDone = required.filter(s => s.done).length;
  return {
    done, skipped, total: list.length,
    // avanzamento nel piano: le saltate contano come superate
    pct: list.length ? Math.round(((done + skipped) / list.length) * 100) : 0,
    requiredDone, requiredTotal: required.length,
  };
}

/** [{week, sessions[], done, total}] in ordine di settimana */
export function groupByWeek(plan) {
  const map = new Map();
  for (const s of sortedList(plan?.sessions)) {
    const w = s.week ?? 1;
    if (!map.has(w)) map.set(w, []);
    map.get(w).push(s);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([week, sessions]) => ({
    week, sessions,
    done: sessions.filter(s => s.done).length,
    closed: sessions.filter(isClosed).length,
    total: sessions.length,
  }));
}

/** Prima seduta non fatta né saltata che non sia opzionale (se sono rimaste solo opzionali, la prima di quelle). */
export function nextSession(plan) {
  const list = sessionsInOrder(plan?.sessions).filter(s => !isClosed(s));
  return list.find(s => !isOptional(s)) || list[0] || null;
}

/** Settimana "corrente": quella della prossima seduta, altrimenti l'ultima. */
export function currentWeek(plan) {
  const n = nextSession(plan);
  if (n) return n.week ?? 1;
  const weeks = groupByWeek(plan);
  return weeks.length ? weeks[weeks.length - 1].week : 1;
}

export function avgFatigue(plan) {
  const vals = sortedList(plan?.sessions).filter(s => s.done && Number.isFinite(s.fatigue)).map(s => s.fatigue);
  if (!vals.length) return null;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

/** Punti del grafico della fatica: sedute fatte con fatica, in ordine di piano. */
export function fatigueSeries(plan) {
  return sessionsInOrder(plan?.sessions)
    .filter(s => s.done && Number.isFinite(s.fatigue))
    .map(s => ({ id: s.id, week: s.week, day: s.day, type: s.type, fatigue: s.fatigue, date: s.date || '' }));
}

export function lastActivity(plan) {
  const dates = sortedList(plan?.sessions).filter(s => s.done && s.date).map(s => s.date).sort();
  return dates.length ? dates[dates.length - 1] : '';
}

/** Data di oggi in ISO locale (yyyy-mm-dd), non UTC: alle 00:30 in Italia è già il giorno nuovo. */
export function todayIso(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Aggiornamenti per "Fatto": spuntando, se la data manca si mette oggi. */
export function toggleDoneUpdates(session, today = todayIso()) {
  const done = !session.done;
  const u = { done };
  if (done && !session.date) u.date = today;
  if (done && session.skipped) u.skipped = null;   // fatta dopo averla saltata
  return u;
}

/** "Salta": la seduta resta non fatta ma il piano va avanti; di nuovo → torna da fare. */
export function skipUpdates(session) {
  return session?.skipped ? { skipped: null } : { skipped: true, done: false };
}

/** Aggiornamenti per azzerare i progressi del piano (sedute non fatte, senza data/fatica/note). */
export function resetUpdates(plan, keepNotes = false) {
  const u = {};
  for (const s of sortedList(plan?.sessions)) {
    u[`sessions/${s.id}/done`] = false;
    u[`sessions/${s.id}/skipped`] = null;
    u[`sessions/${s.id}/date`] = null;
    u[`sessions/${s.id}/fatigue`] = null;
    u[`sessions/${s.id}/distance`] = null;
    u[`sessions/${s.id}/duration`] = null;
    if (!keepNotes) u[`sessions/${s.id}/notes`] = null;
  }
  return u;
}

export function relativeDay(iso, today = todayIso()) {
  if (!iso) return '';
  const a = Date.parse(iso + 'T00:00:00Z'), b = Date.parse(today + 'T00:00:00Z');
  const diff = Math.round((b - a) / 86400000);
  if (diff === 0) return 'oggi';
  if (diff === 1) return 'ieri';
  if (diff > 1 && diff < 7) return `${diff} giorni fa`;
  if (diff >= 7 && diff < 14) return 'una settimana fa';
  if (diff >= 14 && diff < 60) return `${Math.floor(diff / 7)} settimane fa`;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Scala della fatica percepita (RPE 1–10) con etichette e "test della parola",
 * così il voto è coerente da una seduta all'altra.
 */
export const FATIGUE_SCALE = [
  null,
  { label: 'Molto facile', hint: 'quasi riposo, respiri come camminando' },
  { label: 'Facile', hint: 'potresti andare avanti per ore' },
  { label: 'Leggera', hint: 'parli senza fatica' },
  { label: 'Moderata', hint: 'parli a frasi intere, respiro più profondo' },
  { label: 'Media', hint: 'parli a frasi brevi' },
  { label: 'Impegnativa', hint: 'parli a fatica, poche frasi' },
  { label: 'Dura', hint: 'riesci a dire solo poche parole' },
  { label: 'Molto dura', hint: 'una parola alla volta' },
  { label: 'Durissima', hint: 'quasi impossibile parlare' },
  { label: 'Al limite', hint: 'sforzo massimo, non potevi fare di più' },
];

/** "7 · Dura" (o '' se il valore non è 1–10). */
export function fatigueLabel(n) {
  const e = FATIGUE_SCALE[n];
  return Number.isInteger(n) && e ? e.label : '';
}

/** Aggiornamenti che riportano la seduta com'era prima di `updates` (per "Annulla"). */
export function undoUpdates(session, updates) {
  const u = {};
  for (const k of Object.keys(updates)) u[k] = session?.[k] ?? null;
  if ('done' in u && u.done === null) u.done = false;
  return u;
}

/**
 * Piano da mostrare in home: tra quelli con una seduta da fare, il più usato di recente
 * (ultima seduta fatta, poi ultima modifica). Ritorna { id, plan, next } oppure, se sono tutti
 * completati, { id, plan, next: null } del più recente; null se non c'è nessuna seduta.
 * plans: { id: plan }
 */
export function focusPlan(plans) {
  const pin = pinnedPlanId(plans);
  if (pin && progress(plans[pin]).total > 0) return { id: pin, plan: plans[pin], next: nextSession(plans[pin]) };
  const list = Object.entries(plans || {}).filter(([, p]) => !isExtraPlan(p))
    .map(([id, plan]) => ({ id, plan, next: nextSession(plan), total: progress(plan).total, last: lastActivity(plan) }))
    .filter(x => x.total > 0)
    .sort((a, b) => (b.last || '').localeCompare(a.last || '') || (b.plan.updatedAt || 0) - (a.plan.updatedAt || 0));
  const pick = list.find(x => x.next) || list[0];
  return pick ? { id: pick.id, plan: pick.plan, next: pick.next } : null;
}

/** Riga "questa settimana": sedute della settimana corrente con stato done / next / todo e opzionali. */
export function weekStrip(plan) {
  const week = currentWeek(plan);
  const next = nextSession(plan);
  const g = groupByWeek(plan).find(w => w.week === week);
  if (!g) return null;
  // riepilogo: km e minuti delle sedute fatte in questa settimana del piano
  let km = 0, min = 0;
  for (const s of g.sessions) {
    if (!s.done) continue;
    if (Number.isFinite(s.distance)) km += s.distance;
    if (Number.isFinite(s.duration)) min += s.duration;
  }
  return {
    week, done: g.done, total: g.total,
    skipped: g.sessions.filter(s => !s.done && s.skipped).length,
    km: Math.round(km * 100) / 100, min,
    items: g.sessions.map(s => ({
      id: s.id, day: s.day || '', type: s.type || '',
      state: s.done ? 'done' : s.skipped ? 'skipped' : (next && s.id === next.id ? 'next' : 'todo'),
      optional: isOptional(s),
    })),
  };
}

/** Etichetta corta del giorno per la riga settimana: "Lunedì" → "Lun", "Sab/Dom" resta. */
export function dayShort(day) {
  const d = String(day || '').trim();
  if (!d) return '·';
  if (d.includes('/')) return d.length <= 7 ? d : d.slice(0, 7);
  return d.length <= 3 ? d : d.slice(0, 3);
}

/**
 * Km e minuti per settimana (solo sedute fatte con almeno uno dei due).
 * → { weeks: [{ week, km, min, count }], km, min, count } oppure null se non c'è niente.
 */
/** Passo in secondi al km da km e minuti; null se manca un dato o è fuori scala (1:30–30:00 /km). */
export function paceSec(distance, duration) {
  if (!(Number.isFinite(distance) && distance > 0 && Number.isFinite(duration) && duration > 0)) return null;
  const p = Math.round((duration * 60) / distance);
  return p >= 90 && p <= 1800 ? p : null;
}

/** 375 → "6:15" (minuti:secondi al km) */
export function formatPace(sec) {
  if (!Number.isFinite(sec)) return '';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Gruppo per il passo: corsa e camminata hanno passi molto diversi, vanno tenute separate. */
export function paceGroup(type) {
  const t = typeTone(type);
  if (t === 'run' || /ripetut|interval|fartlek|gara|test|trail|run/i.test(String(type ?? ''))) return 'run';   // gare e ripetute sono corse
  return t === 'walk' ? 'walk' : 'other';
}
export const PACE_GROUP_LABEL = { run: 'Corsa', walk: 'Camminata', other: 'Altro' };

/** Sedute fatte con km e durata, in ordine: [{ id, week, day, type, date, distance, duration, pace, group }] */
export function paceSeries(plan) {
  const out = [];
  for (const s of sessionsInOrder(plan?.sessions)) {
    if (!s.done) continue;
    const pace = paceSec(s.distance, s.duration);
    if (pace == null) continue;
    out.push({ id: s.id, week: s.week ?? 1, day: s.day, type: s.type, date: s.date || '', distance: s.distance, duration: s.duration, pace, group: paceGroup(s.type) });
  }
  return out;
}

/**
 * Record personali su tutti i piani (solo sedute fatte):
 * corsa più lunga (km), passo migliore di corsa (almeno 1 km), seduta più lunga (minuti), settimana con più km.
 * Ognuno → { value, planId, planTitle, sid, week, day, type, date } oppure null. A parità resta il primo.
 */
export function personalRecords(plans) {
  let longestRun = null, bestPace = null, longestTime = null;
  const weeks = new Map();
  for (const [planId, plan] of Object.entries(plans || {})) {
    for (const s of sessionsInOrder(plan?.sessions)) {
      if (!s.done) continue;
      const ref = { planId, planTitle: plan.title || '', sid: s.id, week: s.week ?? 1, day: s.day || '', type: s.type || '', date: s.date || '', ...(isExtraPlan(plan) ? { extra: true } : {}) };
      const d = Number.isFinite(s.distance) && s.distance > 0 ? s.distance : 0;
      const t = Number.isFinite(s.duration) && s.duration > 0 ? s.duration : 0;
      const run = paceGroup(s.type) === 'run';
      if (run && d && (!longestRun || d > longestRun.value)) longestRun = { ...ref, value: d };
      const p = run && d >= 1 ? paceSec(d, t) : null;
      if (p != null && (!bestPace || p < bestPace.value)) bestPace = { ...ref, value: p };
      if (t && (!longestTime || t > longestTime.value)) longestTime = { ...ref, value: t };
      if (d && !ref.extra) {   // le sedute fuori piano non hanno una settimana del piano
        const k = planId + '|' + ref.week;
        if (!weeks.has(k)) weeks.set(k, { planId, planTitle: ref.planTitle, week: ref.week, value: 0 });
        weeks.get(k).value += d;
      }
    }
  }
  let bestWeek = null;
  for (const w of weeks.values()) if (!bestWeek || w.value > bestWeek.value + 1e-9) bestWeek = { ...w, value: Math.round(w.value * 100) / 100 };
  return { longestRun, bestPace, longestTime, bestWeek };
}

/** Record battuti passando da `before` ad `after` (solo se prima ce n'era già uno): ['bestPace', …] */
export function brokenRecords(before, after) {
  const lowerIsBetter = { bestPace: true };
  return Object.keys(after || {}).filter(k => {
    const a = after[k], b = before?.[k];
    if (!a || !b) return false;
    return lowerIsBetter[k] ? a.value < b.value : a.value > b.value + 1e-9;
  });
}

export function weeklyVolume(plan) {
  const by = new Map();
  let km = 0, min = 0, count = 0;
  const pg = {};   // passo per gruppo (corsa/camminata/altro): km e minuti delle sedute con entrambi i dati
  for (const s of sessionsInOrder(plan?.sessions)) {
    const d = Number.isFinite(s.distance) ? s.distance : 0, t = Number.isFinite(s.duration) ? s.duration : 0;
    if (!s.done || (!d && !t)) continue;
    const w = s.week ?? 1;
    if (!by.has(w)) by.set(w, { week: w, km: 0, min: 0, count: 0 });
    const e = by.get(w);
    e.km += d; e.min += t; e.count++;
    km += d; min += t; count++;
    if (paceSec(d, t) != null) { const g = (pg[paceGroup(s.type)] ??= { km: 0, min: 0 }); g.km += d; g.min += t; }
  }
  if (!count) return null;
  const r2 = (n) => Math.round(n * 100) / 100;
  // passo medio pesato (minuti totali / km totali), separato per corsa e camminata
  const paces = Object.fromEntries(['run', 'walk', 'other'].filter(g => pg[g]).map(g => [g, paceSec(pg[g].km, pg[g].min)]).filter(([, v]) => v != null));
  return { weeks: [...by.values()].map(e => ({ ...e, km: r2(e.km) })), km: r2(km), min, count, paces };
}

/**
 * Totali dell'anno su tutti i piani: sedute fatte con data in quell'anno, km e minuti.
 * → { year, sessions, km, min } (sessions 0 se nell'anno non c'è niente).
 */
export function yearTotals(plans, year = new Date().getFullYear()) {
  const pre = `${year}-`;
  let sessions = 0, km = 0, min = 0;
  for (const plan of Object.values(plans || {})) {
    for (const s of sortedList(plan?.sessions)) {
      if (!s.done || !String(s.date || '').startsWith(pre)) continue;
      sessions++;
      if (Number.isFinite(s.distance)) km += s.distance;
      if (Number.isFinite(s.duration)) min += s.duration;
    }
  }
  return { year, sessions, km: Math.round(km * 10) / 10, min };
}

/**
 * Diario: tutte le sedute fatte di tutti i piani, dalla più recente.
 * [{ planId, planTitle, sid, date, week, day, type, workout, distance, duration, fatigue, notes }]
 * Quelle senza data vanno in fondo.
 */
export function diaryEntries(plans) {
  const out = [];
  const shoes = plans?.[settingsPlanId(plans)]?.shoes || {};
  const shoeNames = Object.fromEntries(Object.entries(shoes).map(([id, x]) => [id, x?.name || '']));
  for (const [planId, plan] of Object.entries(plans || {})) {
    for (const s of sessionsInOrder(plan?.sessions)) {
      if (!s.done) continue;
      out.push({
        planId, planTitle: plan.title || '', sid: s.id, order: s.order ?? 0,
        date: s.date || '', week: s.week ?? 1, day: s.day || '', type: s.type || '', workout: s.workout || '',
        distance: Number.isFinite(s.distance) ? s.distance : null, duration: Number.isFinite(s.duration) ? s.duration : null,
        fatigue: Number.isFinite(s.fatigue) ? s.fatigue : null, notes: s.notes || '',
        shoe: s.shoe || '', shoeName: (s.shoe && shoeNames[s.shoe]) || '',
        ...(isExtraPlan(plan) ? { extra: true } : {}),
      });
    }
  }
  return out.sort((a, b) => (b.date || '0').localeCompare(a.date || '0')
    || a.planTitle.localeCompare(b.planTitle) || b.week - a.week || b.order - a.order);
}

const fold = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Ricerca nel diario (note, tipo, allenamento, piano, giorno), senza badare ad accenti e maiuscole. */
export function filterDiary(entries, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  return entries.filter(e => {
    const hay = fold([e.notes, e.type, e.workout, e.planTitle, e.day].join(' '));
    return words.every(w => hay.includes(w));
  });
}

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

/** Voci raggruppate per mese: [{ key: '2026-12', label: 'Dicembre 2026', items }] ('' = senza data). */
export function groupDiaryByMonth(entries) {
  const groups = [];
  for (const e of entries) {
    const key = e.date ? e.date.slice(0, 7) : '';
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      const label = key ? `${MONTHS[+key.slice(5, 7) - 1].replace(/^./, c => c.toUpperCase())} ${key.slice(0, 4)}` : 'Senza data';
      g = { key, label, items: [] };
      groups.push(g);
    }
    g.items.push(e);
  }
  return groups;
}

const WD = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
/** "2026-12-08" → { wd: 'lun', d: 8 } */
export function diaryDay(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return { wd: WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()], d, mon: MONTHS[m - 1].slice(0, 3), y };
}

// ── ordinamento del diario ──────────────────────────────────────

export const DIARY_SORTS = [
  { id: 'recent', label: 'Più recenti', short: 'più recenti' },
  { id: 'oldest', label: 'Più vecchie', short: 'più vecchie' },
  { id: 'km', label: 'Più km', short: 'più km' },
  { id: 'time', label: 'Più lunghe (durata)', short: 'più lunghe' },
  { id: 'pace', label: 'Passo più veloce', short: 'passo più veloce' },
  { id: 'fatigue', label: 'Più faticose', short: 'più faticose' },
  { id: 'easy', label: 'Più facili', short: 'più facili' },
];

/** Ordina le voci del diario (già in ordine "più recenti"). Chi non ha il valore va in fondo; a parità, la più recente prima. */
export function sortDiary(entries, id = 'recent') {
  const list = entries.slice();
  if (id === 'recent' || !DIARY_SORTS.some(s => s.id === id)) return list;
  if (id === 'oldest') {
    const dated = list.filter(e => e.date).reverse();
    return [...dated, ...list.filter(e => !e.date)];
  }
  const val = {
    km: (e) => e.distance,
    time: (e) => e.duration,
    pace: (e) => paceSec(e.distance, e.duration),
    fatigue: (e) => e.fatigue,
    easy: (e) => e.fatigue,
  }[id];
  const asc = id === 'pace' || id === 'easy';
  const idx = new Map(list.map((e, i) => [e, i]));
  return list.sort((a, b) => {
    const va = val(a), vb = val(b);
    if (va == null || vb == null) return (va == null) - (vb == null) || idx.get(a) - idx.get(b);
    return (asc ? va - vb : vb - va) || idx.get(a) - idx.get(b);
  });
}

// ── esportazione del diario ─────────────────────────────────────

export const DIARY_HEADER = ['Data', 'Giorno', 'Piano', 'Settimana', 'Tipo', 'Allenamento', 'Km', 'Durata (min)', 'Passo (min/km)', 'Fatica (1-10)', 'Note', 'Scarpe'];

/** Voci del diario → testo .csv per Excel in italiano: separatore ";", virgola decimale, BOM UTF-8.
 *  Ordine cronologico (dalla più vecchia), le sedute senza data in fondo. */
export function diaryToCsv(entries) {
  const dated = entries.filter(e => e.date).slice().reverse();
  const rows = [DIARY_HEADER, ...[...dated, ...entries.filter(e => !e.date)].map(e => {
    const pc = paceSec(e.distance, e.duration);
    return [formatDateIt(e.date), e.day ?? '', e.planTitle ?? '', e.extra ? '' : e.week ?? '', e.type ?? '', e.workout ?? '',
      Number.isFinite(e.distance) ? formatDistance(e.distance) : '', e.duration ?? '',
      pc != null ? formatPace(pc) : '', e.fatigue ?? '', e.notes ?? '', e.shoeName ?? ''];
  })];
  const cell = (v) => { const t = v == null ? '' : String(v); return /[";\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  return '\uFEFF' + rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

/** Nome del file: diario-2026-12-11.csv */
export function diaryFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `diario-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.csv`;
}

// ── filtri del diario ───────────────────────────────────────────

export const FATIGUE_BANDS = [
  { id: 'easy', label: 'Facile', range: [1, 3] },
  { id: 'mid', label: 'Moderata', range: [4, 6] },
  { id: 'hard', label: 'Dura', range: [7, 8] },
  { id: 'max', label: 'Al limite', range: [9, 10] },
];
export const PERIODS = [
  { id: 'all', label: 'Sempre' },
  { id: '30', label: 'Ultimi 30 giorni' },
  { id: '90', label: 'Ultimi 3 mesi' },
  { id: 'year', label: "Quest'anno" },
  { id: 'custom', label: 'Scegli le date' },
];
export const WEEKDAYS = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];

export const emptyDiaryFilter = () => ({ types: [], plans: [], fatigue: [], weekdays: [], period: 'all', from: '', to: '', kmMin: null, kmMax: null, onlyNotes: false });

/** Tipi di seduta presenti nel diario, per numero di sedute (poi alfabetico). */
export function diaryTypes(entries) {
  const n = new Map();
  for (const e of entries) if (e.type) n.set(e.type, (n.get(e.type) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it')).map(([type, count]) => ({ type, count }));
}

/** Piani presenti nel diario (id, titolo, sedute), nell'ordine del diario. */
export function diaryPlans(entries) {
  const m = new Map();
  for (const e of entries) { const p = m.get(e.planId) || { id: e.planId, title: e.planTitle, count: 0 }; p.count++; m.set(e.planId, p); }
  return [...m.values()];
}

/** Intervallo di date [from, to] (ISO, '' = aperto) del periodo scelto. */
export function periodRange(f, today = todayIso()) {
  const back = (days) => { const d = new Date(today + 'T12:00:00'); d.setDate(d.getDate() - days); return todayIso(d); };
  if (f.period === '30') return [back(29), ''];
  if (f.period === '90') return [back(89), ''];
  if (f.period === 'year') return [today.slice(0, 4) + '-01-01', ''];
  if (f.period === 'custom') return [f.from || '', f.to || ''];
  return ['', ''];
}

const weekdayOf = (iso) => { const d = new Date(iso + 'T12:00:00'); return WEEKDAYS[(d.getDay() + 6) % 7]; };

/** Applica i filtri (tutti in AND; dentro lo stesso gruppo in OR). Le sedute senza data escono se si filtra per data o giorno. */
export function applyDiaryFilter(entries, f, today = todayIso()) {
  if (!f) return entries;
  const [from, to] = periodRange(f, today);
  const bands = FATIGUE_BANDS.filter(b => f.fatigue.includes(b.id));
  return entries.filter(e => {
    if (f.types.length && !f.types.includes(e.type)) return false;
    if (f.plans.length && !f.plans.includes(e.planId)) return false;
    if (bands.length && !(e.fatigue != null && bands.some(b => e.fatigue >= b.range[0] && e.fatigue <= b.range[1]))) return false;
    if ((from || to || f.weekdays.length) && !e.date) return false;
    if (from && e.date < from) return false;
    if (to && e.date > to) return false;
    if (f.weekdays.length && !f.weekdays.includes(weekdayOf(e.date))) return false;
    if (f.kmMin != null && !(e.distance != null && e.distance >= f.kmMin)) return false;
    if (f.kmMax != null && !(e.distance != null && e.distance <= f.kmMax)) return false;
    if (f.onlyNotes && !String(e.notes || '').trim()) return false;
    return true;
  });
}

/** Etichette dei filtri attivi (per i "chip" rimovibili): [{key, label}]. key = gruppo:valore. */
export function diaryFilterChips(f, entries = []) {
  const out = [];
  const plans = new Map(diaryPlans(entries).map(p => [p.id, p.title]));
  for (const t of f.types) out.push({ key: 'types:' + t, label: t });
  for (const p of f.plans) out.push({ key: 'plans:' + p, label: plans.get(p) || 'Piano' });
  for (const b of FATIGUE_BANDS) if (f.fatigue.includes(b.id)) out.push({ key: 'fatigue:' + b.id, label: `Fatica ${b.label.toLowerCase()} (${b.range.join('-')})` });
  if (f.period !== 'all') {
    const dIt = (iso) => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '';
    const label = f.period === 'custom'
      ? (f.from && f.to ? `${dIt(f.from)} – ${dIt(f.to)}` : f.from ? `Dal ${dIt(f.from)}` : f.to ? `Fino al ${dIt(f.to)}` : '')
      : PERIODS.find(p => p.id === f.period)?.label;
    if (label) out.push({ key: 'period:', label });
  }
  if (f.weekdays.length) out.push({ key: 'weekdays:', label: WEEKDAYS.filter(w => f.weekdays.includes(w)).map(w => w[0].toUpperCase() + w.slice(1)).join(', ') });
  const km = (n) => String(n).replace('.', ',');
  if (f.kmMin != null || f.kmMax != null) out.push({ key: 'km:', label: f.kmMin != null && f.kmMax != null ? `${km(f.kmMin)}–${km(f.kmMax)} km` : f.kmMin != null ? `Almeno ${km(f.kmMin)} km` : `Fino a ${km(f.kmMax)} km` });
  if (f.onlyNotes) out.push({ key: 'onlyNotes:', label: 'Con note' });
  return out;
}

/** Toglie un filtro dato il key di diaryFilterChips. */
export function removeDiaryFilter(f, key) {
  const [g, v] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const n = { ...f, types: [...f.types], plans: [...f.plans], fatigue: [...f.fatigue], weekdays: [...f.weekdays] };
  if (['types', 'plans', 'fatigue'].includes(g)) n[g] = n[g].filter(x => x !== v);
  if (g === 'period') Object.assign(n, { period: 'all', from: '', to: '' });
  if (g === 'weekdays') n.weekdays = [];
  if (g === 'km') Object.assign(n, { kmMin: null, kmMax: null });
  if (g === 'onlyNotes') n.onlyNotes = false;
  return n;
}

// ── piano fissato in cima ───────────────────────────────────────

/** Id del piano fissato (quello con pinnedAt più recente), o null. */
export function pinnedPlanId(plans) {
  let best = null, t = 0;
  for (const [id, p] of Object.entries(plans || {})) if (!isExtraPlan(p) && Number(p?.pinnedAt) > t) { t = Number(p.pinnedAt); best = id; }
  return best;
}

/** Aggiornamenti {"id/pinnedAt": v} per fissare planId (o per toglierlo se pin = false). Uno solo alla volta. */
export function pinUpdates(plans, planId, pin = true, now = Date.now()) {
  const rel = {};
  for (const [id, p] of Object.entries(plans || {})) if (p?.pinnedAt != null && id !== planId) rel[`${id}/pinnedAt`] = null;
  rel[`${planId}/pinnedAt`] = pin ? now : null;
  return rel;
}

// ── sedute fuori piano ──────────────────────────────────────────
// Vivono in un "piano" nascosto (kind: 'extra'): così contano da sole in diario, totali e record,
// ma non compaiono tra i piani né nella Prossima seduta.

export const EXTRA_TITLE = 'Fuori piano';
export const EXTRA_TYPES = ['Corsa', 'Corsa lunga', 'Ripetute', 'Camminata', 'Gara', 'Bici', 'Pesi'];
const DAY_NAMES = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

export const isExtraPlan = (p) => p?.kind === 'extra';

/** Id del piano delle sedute fuori piano (il più vecchio, se per caso ce n'è più d'uno), o null. */
export function extraPlanId(plans) {
  const list = Object.entries(plans || {}).filter(([, p]) => isExtraPlan(p))
    .sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0) || a[0].localeCompare(b[0]));
  return list[0]?.[0] ?? null;
}

/** Nome del giorno ("Sabato") da una data ISO. */
export function dayName(iso) {
  const d = new Date(String(iso) + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? '' : DAY_NAMES[(d.getDay() + 6) % 7];
}

/** Seduta fuori piano pronta da salvare (già fatta). v = {date, type, distance, duration, fatigue, notes}. */
export function extraSession(v, order = Date.now()) {
  const s = { order, week: 1, day: dayName(v.date), type: String(v.type || 'Corsa').trim().slice(0, 60) || 'Corsa', workout: '', done: true, date: v.date };
  if (Number.isFinite(v.distance)) s.distance = v.distance;
  if (Number.isFinite(v.duration)) s.duration = v.duration;
  if (Number.isInteger(v.fatigue)) s.fatigue = v.fatigue;
  if (v.notes) s.notes = String(v.notes).slice(0, 2000);
  if (v.shoe) s.shoe = String(v.shoe).slice(0, 40);
  return s;
}

/** Nuovo piano "Fuori piano" con la prima seduta. */
export function extraPlanRecord(sid, session) {
  return { title: EXTRA_TITLE, kind: 'extra', source: 'extra', sessions: { [sid]: session } };
}

// ── obiettivo della settimana ───────────────────────────────────
// Salvato in un record nascosto tra i piani (kind: 'settings', campo weekGoal = { type, value }):
// così si sincronizza e funziona offline come il resto. La settimana va da lunedì a domenica.

export const GOAL_TYPES = [
  { id: 'km', label: 'Km', unit: 'km', step: 1, max: 300, def: 10 },
  { id: 'sessions', label: 'Uscite', unit: 'uscite', step: 1, max: 14, def: 3 },
  { id: 'min', label: 'Minuti', unit: 'min', step: 15, max: 1500, def: 120 },
];
export const isSettingsPlan = (p) => p?.kind === 'settings';
/** Record nascosti (sedute fuori piano, impostazioni): non sono piani da mostrare. */
export const isHiddenPlan = (p) => !!p?.kind;

export function settingsPlanId(plans) {
  const list = Object.entries(plans || {}).filter(([, p]) => isSettingsPlan(p))
    .sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0) || a[0].localeCompare(b[0]));
  return list[0]?.[0] ?? null;
}

/** Obiettivo valido { type, value } o null. */
export function weekGoal(plans) {
  const g = plans?.[settingsPlanId(plans)]?.weekGoal;
  const t = GOAL_TYPES.find(x => x.id === g?.type);
  return t && Number(g.value) > 0 ? { type: t.id, value: Number(g.value) } : null;
}

/** Lunedì e domenica (ISO) della settimana che contiene `today`. */
export function weekBounds(today = todayIso()) {
  const d = new Date(today + 'T12:00:00');
  const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  return [todayIso(mon), todayIso(sun)];
}

/** Totali di una settimana (sedute fatte con data tra lunedì e domenica, di tutti i piani e fuori piano). */
export function weekTotals(plans, today = todayIso()) {
  const [from, to] = weekBounds(today);
  let km = 0, min = 0, sessions = 0;
  const days = new Set();
  for (const plan of Object.values(plans || {})) {
    for (const s of sessionsInOrder(plan?.sessions)) {
      if (!s.done || !s.date || s.date < from || s.date > to) continue;
      sessions++; days.add(s.date);
      if (Number.isFinite(s.distance)) km += s.distance;
      if (Number.isFinite(s.duration)) min += s.duration;
    }
  }
  return { from, to, km: Math.round(km * 100) / 100, min, sessions, days: [...days].sort() };
}

/** Avanzamento verso l'obiettivo: { goal, value, left, pct (0-100), reached, daysLeft } o null senza obiettivo. */
export function goalProgress(plans, today = todayIso()) {
  const goal = weekGoal(plans);
  if (!goal) return null;
  const w = weekTotals(plans, today);
  const value = goal.type === 'km' ? w.km : goal.type === 'min' ? w.min : w.sessions;
  const left = Math.max(0, Math.round((goal.value - value) * 100) / 100);
  const daysLeft = Math.round((new Date(w.to + 'T12:00:00') - new Date(today + 'T12:00:00')) / 864e5) + 1;
  return { goal, value, left, pct: Math.min(100, Math.round(value / goal.value * 100)), reached: value >= goal.value, daysLeft, week: w };
}

/** Media delle ultime `n` settimane intere (per suggerire un obiettivo): { km, min, sessions }. */
export function recentWeeklyAverage(plans, today = todayIso(), n = 4) {
  const [mon] = weekBounds(today);
  const sum = { km: 0, min: 0, sessions: 0 };
  for (let i = 1; i <= n; i++) {
    const d = new Date(mon + 'T12:00:00'); d.setDate(d.getDate() - 7 * i);
    const w = weekTotals(plans, todayIso(d));
    sum.km += w.km; sum.min += w.min; sum.sessions += w.sessions;
  }
  return { km: Math.round(sum.km / n * 10) / 10, min: Math.round(sum.min / n), sessions: Math.round(sum.sessions / n * 10) / 10 };
}

/** Scrittura per salvare (o togliere, goal = null) l'obiettivo: { create } se il record non c'è ancora, altrimenti { planId, updates }. */
export function goalWrite(plans, goal) {
  if (!goal && !settingsPlanId(plans)) return null;
  return settingsWrite(plans, { weekGoal: goal ? { type: goal.type, value: goal.value } : null });
}

/** Scrittura nel record delle impostazioni (lo crea se manca): { create } o { planId, updates } con percorsi relativi. */
export function settingsWrite(plans, updates) {
  const id = settingsPlanId(plans);
  if (id) return { planId: id, updates };
  const rec = { title: 'Impostazioni', kind: 'settings', source: 'settings' };
  for (const [k, v] of Object.entries(updates)) if (v != null) setPath(rec, k, v);
  return { create: rec };
}
const setPath = (o, path, v) => { const ks = path.split('/'); ks.slice(0, -1).forEach(k => { o = (o[k] ??= {}); }); o[ks[ks.length - 1]] = v; };

// ── calendario del diario ───────────────────────────────────────

export const MONTH_NAMES = MONTHS;

/** "2026-12" → griglia del mese da lunedì: [[{ iso, d, inMonth }, …7], …] (4–6 settimane). */
export function monthGrid(ym) {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1, 12);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const last = new Date(y, m, 0, 12);
  const weeks = [];
  for (const d = new Date(start); d <= last || weeks.length === 0 || weeks[weeks.length - 1].length < 7;) {
    if (!weeks.length || weeks[weeks.length - 1].length === 7) { if (d > last) break; weeks.push([]); }
    weeks[weeks.length - 1].push({ iso: todayIso(d), d: d.getDate(), inMonth: d.getMonth() === m - 1 });
    d.setDate(d.getDate() + 1);
  }
  return weeks;
}

/** Voci del diario per giorno: Map iso → [voci]. */
export function entriesByDay(entries) {
  const m = new Map();
  for (const e of entries) if (e.date) { if (!m.has(e.date)) m.set(e.date, []); m.get(e.date).push(e); }
  return m;
}

/** Totali di un mese ("2026-12") sulle voci date: { sessions, km, min, days }. */
export function monthTotals(entries, ym) {
  let sessions = 0, km = 0, min = 0;
  const days = new Set();
  for (const e of entries) {
    if (!e.date || e.date.slice(0, 7) !== ym) continue;
    sessions++; days.add(e.date);
    if (e.distance != null) km += e.distance;
    if (e.duration != null) min += e.duration;
  }
  return { sessions, km: Math.round(km * 100) / 100, min, days: days.size };
}

/** Mese spostato di n: ("2026-12", 1) → "2027-01". */
export function shiftMonth(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Etichetta "Dicembre 2026". */
export const monthLabel = (ym) => `${MONTHS[+ym.slice(5, 7) - 1].replace(/^./, c => c.toUpperCase())} ${ym.slice(0, 4)}`;

// ── scarpe ──────────────────────────────────────────────────────
// Nel record impostazioni: shoes/{id} = { name, limit, startKm, retired, createdAt }, defaultShoe = id.
// Ogni seduta può avere shoe = id. Km di una scarpa = startKm + km delle sedute fatte con quella scarpa.

export const SHOE_LIMIT = 700;
export const SHOE_WARN = 0.85;   // "quasi da cambiare" dall'85% del limite

/** Scarpe con i km: [{ id, name, limit, startKm, retired, km, pct, state: 'ok'|'warn'|'over', sessions, last }], attive prima. */
export function shoesList(plans) {
  const set = plans?.[settingsPlanId(plans)] || {};
  const raw = set.shoes || {};
  const used = {};
  for (const plan of Object.values(plans || {})) {
    for (const s of Object.values(plan?.sessions || {})) {
      if (!s?.done || !s.shoe || !raw[s.shoe]) continue;
      const u = (used[s.shoe] ??= { km: 0, sessions: 0, last: '' });
      u.sessions++;
      if (Number.isFinite(s.distance)) u.km += s.distance;
      if (s.date && s.date > u.last) u.last = s.date;
    }
  }
  return Object.entries(raw).map(([id, x]) => {
    const limit = Number(x?.limit) > 0 ? Number(x.limit) : SHOE_LIMIT;
    const startKm = Number(x?.startKm) > 0 ? Number(x.startKm) : 0;
    const u = used[id] || { km: 0, sessions: 0, last: '' };
    const km = Math.round((startKm + u.km) * 10) / 10;
    const ratio = km / limit;
    return { id, name: x?.name || 'Scarpe', limit, startKm, retired: !!x?.retired, createdAt: x?.createdAt || 0, km,
      pct: Math.min(100, Math.round(ratio * 100)), state: ratio >= 1 ? 'over' : ratio >= SHOE_WARN ? 'warn' : 'ok', sessions: u.sessions, last: u.last,
      isDefault: set.defaultShoe === id };
  }).sort((a, b) => a.retired - b.retired || a.createdAt - b.createdAt || a.name.localeCompare(b.name, 'it'));
}

/** Scarpe proposte per una seduta: quelle già scelte, altrimenti le preferite (se attive) per corse e camminate. */
export function shoeForSession(plans, session) {
  const list = shoesList(plans);
  if (session?.shoe && list.some(x => x.id === session.shoe)) return session.shoe;
  const def = list.find(x => x.isDefault && !x.retired);
  return def && paceGroup(session?.type) !== 'other' ? def.id : '';
}

/** Scarpe che con le nuove sedute hanno passato la soglia: [{ shoe, level: 'warn'|'over' }]. */
export function shoeAlerts(before, after) {
  const old = new Map(before.map(x => [x.id, x.state]));
  const rank = { ok: 0, warn: 1, over: 2 };
  return after.filter(x => !x.retired && rank[x.state] > rank[old.get(x.id) ?? 'ok']).map(x => ({ shoe: x, level: x.state }));
}

/** Aggiornamenti per creare/modificare una scarpa (id nuovo → creazione). */
export function shoeUpdates(id, v, now = Date.now(), isNew = false) {
  const u = {
    [`shoes/${id}/name`]: String(v.name || '').trim().slice(0, 60) || 'Scarpe',
    [`shoes/${id}/limit`]: Number(v.limit) > 0 ? Math.round(Number(v.limit)) : SHOE_LIMIT,
    [`shoes/${id}/startKm`]: Number(v.startKm) > 0 ? Math.round(Number(v.startKm) * 10) / 10 : null,
  };
  if (isNew) u[`shoes/${id}/createdAt`] = now;
  return u;
}
