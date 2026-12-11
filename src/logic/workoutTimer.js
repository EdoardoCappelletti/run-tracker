// workoutTimer.js — PURO: dal testo dell'allenamento alle fasi del timer, e stato del timer in un istante.
// Capisce le forme usate nei piani: "8 × (1' corsa / 2' camminata)", "6 x (3' corsa / 1'30" camminata)",
// "35' al 10-12%", "10' camminata + 20' corsa", "Poi pesi 25'". Le durate devono avere un'unità
// (' " min sec h oppure m:ss), così "4,5 km/h" o "10-12%" non vengono scambiati per tempi.

const DUR_RE = /(?:(\d+)\s*h(?:\s*(\d{1,2}))?(?![a-z]))|(?:(\d{1,3}):(\d{2})(?!\d))|(?:(\d+(?:[.,]\d+)?)\s*(?:'|min(?:uti)?\b|m\b)\s*(?:(\d{1,2})\s*(?:"|s\b|sec\b))?)|(?:(\d+)\s*(?:"|s\b|sec(?:ondi)?\b))/i;

/** Normalizza apici e segni di moltiplicazione. */
function norm(text) {
  return String(text || '')
    .replace(/[’‘´`]/g, "'").replace(/[”“″]/g, '"').replace(/''/g, '"').replace(/′/g, "'")
    .replace(/[×✕✖]/g, 'x');
}

/** Prima durata trovata nel testo → { sec, index, length } oppure null. */
export function findDuration(text) {
  const m = DUR_RE.exec(text);
  if (!m) return null;
  let sec;
  if (m[1] !== undefined) sec = Number(m[1]) * 3600 + Number(m[2] || 0) * 60;
  else if (m[3] !== undefined) sec = Number(m[3]) * 60 + Number(m[4]);
  else if (m[5] !== undefined) sec = Math.round(Number(m[5].replace(',', '.')) * 60) + Number(m[6] || 0);
  else sec = Number(m[7]);
  if (!(sec > 0) || sec > 6 * 3600) return null;
  return { sec, index: m.index, length: m[0].length };
}

/** Tipo della fase per il colore: corsa / camminata (recupero) / altro. */
export function phaseKind(label) {
  const l = String(label || '').toLowerCase();
  if (/(cors|run|ripetut|allungo|progressiv|ritmo|gara)/.test(l)) return 'run';
  if (/(cammin|recuper|walk|passo|riposo|pausa)/.test(l)) return 'walk';
  return 'other';
}

function cleanLabel(s) {
  let t = String(s || '').replace(/\([^)]*\)/g, ' ').replace(/[()[\]]/g, ' ').replace(/^\s*(?:poi|e|di|da|\+|,|-|–)\s+/i, '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(?:di|da)\s+/i, '').replace(/[.;:,]+$/, '').trim();
  t = t.split(/\s+(?:al|a|@|con|in pendenza)\s+|,/i)[0].trim();
  if (!t || /^(al|a|in|con|@)\b/i.test(t) || /^[\d\s%,.\-–/kmh]+$/i.test(t)) return '';
  const words = t.split(' ').slice(0, 4).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Segmento "2' camminata" → { label, sec, kind } (fallback per l'etichetta). */
function segmentPhase(seg, fallback) {
  const d = findDuration(seg);
  if (!d) return null;
  const label = cleanLabel(seg.slice(0, d.index) + ' ' + seg.slice(d.index + d.length)) || fallback;
  return { label, sec: d.sec, kind: phaseKind(label) };
}

/** Parti in sequenza ("10' camminata + 20' corsa", "…. Poi pesi 25'") → fasi singole. */
function sequence(text, fallback) {
  const out = [];
  for (const part of text.split(/\s*(?:\+|;|\.\s|,\s(?=\D*\d+\s*['"m])|\bpoi\b|\bquindi\b)\s*/i)) {
    if (!part || !part.trim()) continue;
    const p = segmentPhase(part, fallback);
    if (p) out.push(p);
  }
  return out;
}

/**
 * Testo dell'allenamento → blocchi: [{ type:'single', label, sec, kind } | { type:'reps', n, items:[…] }].
 * Ritorna [] se non c'è nessuna durata riconoscibile.
 */
export function parseWorkout(text, fallbackLabel = 'Allenamento') {
  const t = norm(text);
  const blocks = [];
  const rep = /(\d{1,2})\s*x\s*(?:\(([^)]*)\)|([^.;]+))/i.exec(t);
  if (rep) {
    const n = Number(rep[1]);
    const inner = rep[2] ?? rep[3];
    const items = inner.split(/\s*(?:\/|\+|,|\be\b)\s*/i).map(s => segmentPhase(s, '')).filter(Boolean)
      .map((p, i) => ({ ...p, label: p.label || (i % 2 ? 'Recupero' : fallbackLabel) }));
    if (n >= 1 && n <= 50 && items.length) {
      for (const p of sequence(t.slice(0, rep.index), fallbackLabel)) blocks.push({ type: 'single', ...p });
      blocks.push({ type: 'reps', n, items });
      for (const p of sequence(t.slice(rep.index + rep[0].length), fallbackLabel)) blocks.push({ type: 'single', ...p });
      return blocks;
    }
  }
  for (const p of sequence(t, fallbackLabel)) blocks.push({ type: 'single', ...p });
  return blocks;
}

/** Minuti di riscaldamento / defaticamento scritti nei promemoria ("5' di camminata prima; 5' … dopo"). */
export function warmupFromInfo(info) {
  const text = norm(Object.values(info || {}).map(i => `${i?.label ?? ''}: ${i?.value ?? ''}`).join(' \n '));
  const before = /(\d{1,2})\s*(?:'|min\w*)\s*(?:di\s+)?(?:camminata|riscaldamento)[^.;\n]*?\bprima\b/i.exec(text)
    || /riscaldamento[^.;\n\d]*(\d{1,2})\s*(?:'|min)/i.exec(text);
  const after = /(\d{1,2})\s*(?:'|min\w*)\s*(?:di\s+)?(?:camminata|defaticamento)[^.;\n]*?\bdopo\b/i.exec(text)
    || /defaticamento[^.;\n\d]*(\d{1,2})\s*(?:'|min)/i.exec(text);
  return { warmup: before ? Number(before[1]) : 0, cooldown: after ? Number(after[1]) : 0 };
}

/** Blocchi (+ riscaldamento/defaticamento in minuti) → fasi in fila con ripetizione. */
export function buildPhases(blocks, { warmup = 0, cooldown = 0 } = {}) {
  const phases = [];
  if (warmup > 0) phases.push({ label: 'Riscaldamento', kind: 'walk', sec: warmup * 60 });
  // il defaticamento va dopo l'ultima parte di corsa/camminata (prima di pesi o altro in coda)
  const isMove = (b) => (b.type === 'reps' ? b.items : [b]).some(p => p.kind !== 'other');
  let lastMove = -1;
  blocks.forEach((b, i) => { if (isMove(b)) lastMove = i; });
  const cool = () => { if (cooldown > 0) phases.push({ label: 'Defaticamento', kind: 'walk', sec: cooldown * 60 }); };
  blocks.forEach((b, i) => {
    if (b.type === 'reps') {
      for (let r = 1; r <= b.n; r++) for (const it of b.items) phases.push({ label: it.label, kind: it.kind, sec: it.sec, rep: r, reps: b.n });
    } else phases.push({ label: b.label, kind: b.kind, sec: b.sec });
    if (i === lastMove) cool();
  });
  if (lastMove === -1) cool();
  return phases;
}

export const totalSeconds = (phases) => phases.reduce((a, p) => a + p.sec, 0);

/** Stato del timer dopo `elapsed` secondi: fase corrente, secondi rimasti, prossima fase, fine. */
export function timerAt(phases, elapsed) {
  const total = totalSeconds(phases);
  const e = Math.max(0, Math.min(elapsed, total));
  let acc = 0;
  for (let i = 0; i < phases.length; i++) {
    if (e < acc + phases[i].sec) {
      return { index: i, phase: phases[i], next: phases[i + 1] || null, inPhase: e - acc, remaining: acc + phases[i].sec - e, elapsed: e, total, finished: false };
    }
    acc += phases[i].sec;
  }
  return { index: phases.length, phase: null, next: null, inPhase: 0, remaining: 0, elapsed: total, total, finished: true };
}

/** Secondi da aggiungere per saltare alla fase successiva. */
export function skipSeconds(phases, elapsed) {
  const st = timerAt(phases, elapsed);
  return st.finished ? 0 : st.remaining;
}

/** 75 → "1:15", 3725 → "1:02:05" */
export function clock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
