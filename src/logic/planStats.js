// planStats.js — conti sul piano (logica pura): avanzamento, settimane, prossima attività, fatica, colori dei tipi.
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

/** Attività chiusa: fatta oppure saltata (la prossima attività le ignora entrambe). */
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

/** Prima attività non fatta né saltata che non sia opzionale (se sono rimaste solo opzionali, la prima di quelle). */
export function nextSession(plan) {
  const list = sessionsInOrder(plan?.sessions).filter(s => !isClosed(s));
  return list.find(s => !isOptional(s)) || list[0] || null;
}

/** Settimana "corrente": quella della prossima attività, altrimenti l'ultima. */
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

/** Punti del grafico della fatica: attività fatte con fatica, in ordine di piano. */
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

/** "Salta": l’attività resta non fatta ma il piano va avanti; di nuovo → torna da fare. */
export function skipUpdates(session) {
  return session?.skipped ? { skipped: null } : { skipped: true, done: false };
}

/** Aggiornamenti per azzerare i progressi del piano (attività non fatte, senza data/fatica/note). */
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
 * così il voto è coerente da un’attività all'altra.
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

/** Aggiornamenti che riportano l’attività com'era prima di `updates` (per "Annulla"). */
export function undoUpdates(session, updates) {
  const u = {};
  for (const k of Object.keys(updates)) u[k] = session?.[k] ?? null;
  if ('done' in u && u.done === null) u.done = false;
  return u;
}

/**
 * Piano da mostrare in home: tra quelli con un’attività da fare, il più usato di recente
 * (ultima attività fatta, poi ultima modifica). Ritorna { id, plan, next } oppure, se sono tutti
 * completati, { id, plan, next: null } del più recente; null se non c'è nessuna attività.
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

/** Riga "questa settimana": attività della settimana corrente con stato done / next / todo e opzionali. */
export function weekStrip(plan) {
  const week = currentWeek(plan);
  const next = nextSession(plan);
  const g = groupByWeek(plan).find(w => w.week === week);
  if (!g) return null;
  // riepilogo: km e minuti delle attività fatte in questa settimana del piano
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
 * Km e minuti per settimana (solo attività fatte con almeno uno dei due).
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

/** Attività fatte con km e durata, in ordine: [{ id, week, day, type, date, distance, duration, pace, group }] */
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
 * Record personali su tutti i piani (solo attività fatte):
 * corsa più lunga (km), passo migliore di corsa (almeno 1 km), attività più lunga (minuti), settimana con più km.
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
      if (d && !ref.extra) {   // le attività fuori piano non hanno una settimana del piano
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
  const pg = {};   // passo per gruppo (corsa/camminata/altro): km e minuti delle attività con entrambi i dati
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
 * Totali dell'anno su tutti i piani: attività fatte con data in quell'anno, km e minuti.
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
 * Diario: tutte le attività fatte di tutti i piani, dalla più recente.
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
 *  Ordine cronologico (dalla più vecchia), le attività senza data in fondo. */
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

export const emptyDiaryFilter = () => ({ types: [], plans: [], fatigue: [], weekdays: [], shoes: [], period: 'all', from: '', to: '', kmMin: null, kmMax: null, onlyNotes: false });

/** Scarpe usate nel diario (id, nome, attività), dalle più usate. */
export function diaryShoes(entries) {
  const m = new Map();
  for (const e of entries) if (e.shoe) { const x = m.get(e.shoe) || { id: e.shoe, name: e.shoeName || 'Scarpe eliminate', count: 0 }; x.count++; m.set(e.shoe, x); }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'it'));
}

/** Tipi di attività presenti nel diario, per numero di attività (poi alfabetico). */
export function diaryTypes(entries) {
  const n = new Map();
  for (const e of entries) if (e.type) n.set(e.type, (n.get(e.type) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it')).map(([type, count]) => ({ type, count }));
}

/** Piani presenti nel diario (id, titolo, attività), nell'ordine del diario. */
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

/** Applica i filtri (tutti in AND; dentro lo stesso gruppo in OR). Le attività senza data escono se si filtra per data o giorno. */
export function applyDiaryFilter(entries, f, today = todayIso()) {
  if (!f) return entries;
  const [from, to] = periodRange(f, today);
  const bands = FATIGUE_BANDS.filter(b => f.fatigue.includes(b.id));
  return entries.filter(e => {
    if (f.types.length && !f.types.includes(e.type)) return false;
    if (f.plans.length && !f.plans.includes(e.planId)) return false;
    if (f.shoes?.length && !f.shoes.includes(e.shoe)) return false;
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
  const shoes = new Map(diaryShoes(entries).map(x => [x.id, x.name]));
  for (const x of f.shoes || []) out.push({ key: 'shoes:' + x, label: '👟 ' + (shoes.get(x) || 'Scarpe') });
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
  const n = { ...f, types: [...f.types], plans: [...f.plans], fatigue: [...f.fatigue], weekdays: [...f.weekdays], shoes: [...(f.shoes || [])] };
  if (['types', 'plans', 'fatigue', 'shoes'].includes(g)) n[g] = n[g].filter(x => x !== v);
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

// ── attività fuori piano ──────────────────────────────────────────
// Vivono in un "piano" nascosto (kind: 'extra'): così contano da sole in diario, totali e record,
// ma non compaiono tra i piani né nella Prossima attività.

export const EXTRA_TITLE = 'Fuori piano';
export const EXTRA_TYPES = ['Corsa', 'Corsa lunga', 'Ripetute', 'Camminata', 'Gara', 'Bici', 'Pesi'];
const DAY_NAMES = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

export const isExtraPlan = (p) => p?.kind === 'extra';

/** Id del piano delle attività fuori piano (il più vecchio, se per caso ce n'è più d'uno), o null. */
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

/** Attività fuori piano pronta da salvare (già fatta). v = {date, type, distance, duration, fatigue, notes}. */
export function extraSession(v, order = Date.now()) {
  const s = { order, week: 1, day: dayName(v.date), type: String(v.type || 'Corsa').trim().slice(0, 60) || 'Corsa', workout: '', done: true, date: v.date };
  if (Number.isFinite(v.distance)) s.distance = v.distance;
  if (Number.isFinite(v.duration)) s.duration = v.duration;
  if (Number.isInteger(v.fatigue)) s.fatigue = v.fatigue;
  if (v.notes) s.notes = String(v.notes).slice(0, 2000);
  if (v.shoe) s.shoe = String(v.shoe).slice(0, 40);
  return s;
}

/** Nuovo piano "Fuori piano" con la prima attività. */
export function extraPlanRecord(sid, session) {
  return { title: EXTRA_TITLE, kind: 'extra', source: 'extra', sessions: { [sid]: session } };
}

// ── record impostazioni ─────────────────────────────────────────
// Record nascosto tra i piani (kind: 'settings'): così le impostazioni (es. scarpe) si sincronizzano
// e funzionano offline come il resto.

export const isSettingsPlan = (p) => p?.kind === 'settings';
/** Record nascosti (attività fuori piano, impostazioni): non sono piani da mostrare. */
export const isHiddenPlan = (p) => !!p?.kind;

export function settingsPlanId(plans) {
  const list = Object.entries(plans || {}).filter(([, p]) => isSettingsPlan(p))
    .sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0) || a[0].localeCompare(b[0]));
  return list[0]?.[0] ?? null;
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

/**
 * Riepilogo del mese appena finito (da mostrare nei primi giorni del mese): null se quel mese non ha attività.
 * { ym, label, sessions, km, min, days, prevLabel, compare: { what: 'km'|'sessions', pct } | null,
 *   longestRun: voce | null (corsa più lunga del mese), longestTime: voce | null }
 */
export function monthRecap(entries, today = todayIso()) {
  const ym = shiftMonth(today.slice(0, 7), -1), prevYm = shiftMonth(ym, -1);
  const t = monthTotals(entries, ym);
  if (!t.sessions) return null;
  const p = monthTotals(entries, prevYm);
  let compare = null;
  if (t.km > 0 && p.km > 0) compare = { what: 'km', pct: Math.round((t.km - p.km) / p.km * 100) };
  else if (p.sessions > 0) compare = { what: 'sessions', pct: Math.round((t.sessions - p.sessions) / p.sessions * 100) };
  let longestRun = null, longestTime = null;
  for (const e of entries) {
    if (!e.date || e.date.slice(0, 7) !== ym) continue;
    if (e.distance > 0 && paceGroup(e.type) === 'run' && (!longestRun || e.distance > longestRun.distance)) longestRun = e;
    if (e.duration > 0 && (!longestTime || e.duration > longestTime.duration)) longestTime = e;
  }
  return { ym, label: monthLabel(ym), ...t, prevLabel: monthLabel(prevYm), compare, longestRun, longestTime };
}

/** Etichetta "Dicembre 2026". */
export const monthLabel = (ym) => `${MONTHS[+ym.slice(5, 7) - 1].replace(/^./, c => c.toUpperCase())} ${ym.slice(0, 4)}`;

// ── scarpe ──────────────────────────────────────────────────────
// Nel record impostazioni: shoes/{id} = { name, limit, startKm, retired, createdAt }, defaultShoe = id.
// Ogni attività può avere shoe = id. Km di una scarpa = startKm + km delle attività fatte con quella scarpa.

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

/** Scarpe proposte per un’attività: quelle già scelte, altrimenti le preferite (se attive) per corse e camminate. */
export function shoeForSession(plans, session) {
  const list = shoesList(plans);
  if (session?.shoe && list.some(x => x.id === session.shoe)) return session.shoe;
  const def = list.find(x => x.isDefault && !x.retired);
  return def && paceGroup(session?.type) !== 'other' ? def.id : '';
}

/** Scarpe che con le nuove attività hanno passato la soglia: [{ shoe, level: 'warn'|'over' }]. */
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

// ── avviso di carico troppo rapido ──────────────────────────────
// Confronta la settimana in corso (lunedì–domenica, tutte le attività fatte, anche fuori piano) con la media
// delle 4 settimane prima. Usa i km se ci sono, altrimenti i minuti. Serve una base affidabile: almeno 3 di
// quelle 4 settimane con attività. Scatta oltre +30% e con un aumento che conta (≥ 3 km o ≥ 30 min).

export const LOAD_PCT = 30;
const LOAD_MIN_DIFF = { km: 3, min: 30 };

const mondayOf = (iso) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return todayIso(d); };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return todayIso(d); };

/** Km e minuti per settimana (chiave = lunedì). */
function weeklyLoad(entries) {
  const m = new Map();
  for (const e of entries) {
    if (!e.date) continue;
    const k = mondayOf(e.date);
    const w = m.get(k) || { km: 0, min: 0 };
    if (e.distance > 0) w.km += e.distance;
    if (e.duration > 0) w.min += e.duration;
    m.set(k, w);
  }
  return m;
}

/**
 * Carico della settimana in corso rispetto alla media delle 4 precedenti:
 * { what: 'km'|'min', value, avg, pct, over } oppure null se non c'è una base affidabile.
 */
export function loadCheck(entries, today = todayIso()) {
  const weeks = weeklyLoad(entries), mon = mondayOf(today);
  const cur = weeks.get(mon) || { km: 0, min: 0 };
  const prev = [1, 2, 3, 4].map(i => weeks.get(addDays(mon, -7 * i)) || { km: 0, min: 0 });
  const pick = (what) => {
    const active = prev.filter(w => w[what] > 0).length;
    if (active < 3) return null;
    const avg = prev.reduce((s, w) => s + w[what], 0) / 4;
    const value = Math.round(cur[what] * 10) / 10;
    const pct = Math.round((cur[what] - avg) / avg * 100);
    return { what, value, avg: Math.round(avg * 10) / 10, pct, over: pct > LOAD_PCT && cur[what] - avg >= LOAD_MIN_DIFF[what] };
  };
  return pick('km') || pick('min');
}

// ── "Ripeti la settimana?" ──────────────────────────────────────

/**
 * Se la settimana appena chiusa ha 2 o più attività saltate (non facoltative) e la successiva non è ancora
 * iniziata, propone di ripeterla: { week, skipped } oppure null. `plan.repeatDismissed` = settimana già proposta.
 */
export function repeatOffer(plan, min = 2) {
  const next = nextSession(plan);
  if (!next) return null;
  const list = sessionsInOrder(plan?.sessions);
  const nw = next.week ?? 1;
  if (list.some(s => (s.week ?? 1) === nw && (s.done || s.skipped))) return null;   // settimana già iniziata
  const prevWeeks = list.map(s => s.week ?? 1).filter(w => w < nw);
  if (!prevWeeks.length) return null;
  const week = Math.max(...prevWeeks);
  if (plan.repeatDismissed === week) return null;
  const skipped = list.filter(s => (s.week ?? 1) === week && s.skipped && !s.done && !isOptional(s)).length;
  return skipped >= min ? { week, skipped } : null;
}
