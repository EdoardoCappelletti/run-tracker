// templates.js — PURO: piani consigliati pronti da usare (diversi livelli e durate).
// Gli allenamenti sono scritti nel formato che il timer guidato capisce: "6 × (2' corsa / 2' camminata)",
// "10' corsa facile + 20' corsa a ritmo gara", "Poi rinforzo 15'".
import { LIMITS } from './csvPlan.js';

export const LEVELS = ['Principiante', 'Intermedio', 'Avanzato'];

const D3 = ['Lunedì', 'Mercoledì', 'Sabato'];
const D4 = ['Lunedì', 'Mercoledì', 'Venerdì', 'Domenica'];

const SAFETY = { label: 'Salute', value: 'Se hai dolori, problemi di cuore o di salute, o non ti alleni da molto, chiedi prima al medico. Un dolore che non passa è un buon motivo per fermarsi qualche giorno.' };
const REPEAT = { label: 'Se è troppo dura', value: 'Nessuna fretta: rifai la settimana con il pulsante "Ripeti" e vai avanti quando ti senti pronto. Un’attività saltata si può saltare con "Salta".' };
const WALK_WARMUP = { label: 'Ogni attività', value: "5' di camminata prima; 5' di camminata + stretching dopo." };
const RUN_WARMUP = { label: 'Riscaldamento', value: "10' di corsa lenta e qualche esercizio di mobilità prima; 5' di camminata + stretching dopo." };
const EASY_PACE = { label: 'Ritmo', value: 'Corsa facile = riesci a parlare a frasi intere. Veloce = riesci a dire solo poche parole. Ritmo gara = impegnativo ma costante.' };

const STRENGTH = [
  { name: 'Squat a corpo libero', sets: '3', reps: '12', notes: 'Schiena dritta, peso sui talloni' },
  { name: 'Affondi alternati', sets: '3', reps: '10 per gamba', notes: '' },
  { name: 'Ponte per glutei', sets: '3', reps: '15', notes: '' },
  { name: 'Plank', sets: '3', reps: "30''", notes: 'Pancia in dentro, non inarcare' },
  { name: 'Sollevamento sulle punte', sets: '3', reps: '15', notes: 'Polpacci, anche su un gradino' },
];

/** w(week, [workout giorno 1, giorno 2, …], tipi) → attività della settimana */
function week(n, days, items) {
  return items.map(([type, workout], i) => ({ week: n, day: days[i], type, workout }));
}

export const TEMPLATES = [
  {
    id: 'primi-passi',
    title: 'Primi passi: cammina e corri',
    level: 'Principiante', weeks: 4, perWeek: 3, minutes: '30–35 min',
    desc: 'Alterni corsa leggerissima e camminata. In 4 settimane arrivi a correre 10 minuti di fila.',
    who: 'Per chi parte da zero o riprende dopo tanto tempo.',
    info: [WALK_WARMUP, { label: 'Ritmo', value: 'Corri pianissimo: devi riuscire a parlare a frasi intere. Se ti manca il fiato, rallenta.' }, REPEAT, SAFETY],
    sessions: [
      ...week(1, D3, [['Corsa', "6 × (1' corsa / 2' camminata)"], ['Corsa', "6 × (1' corsa / 2' camminata)"], ['Corsa', "7 × (1' corsa / 2' camminata)"]]),
      ...week(2, D3, [['Corsa', "6 × (1'30\" corsa / 2' camminata)"], ['Corsa', "6 × (1'30\" corsa / 2' camminata)"], ['Corsa', "7 × (1'30\" corsa / 2' camminata)"]]),
      ...week(3, D3, [['Corsa', "6 × (2' corsa / 2' camminata)"], ['Corsa', "5 × (3' corsa / 2' camminata)"], ['Corsa', "5 × (3' corsa / 1'30\" camminata)"]]),
      ...week(4, D3, [['Corsa', "4 × (4' corsa / 1'30\" camminata)"], ['Corsa', "3 × (6' corsa / 2' camminata)"], ['Test', "10' corsa continua al ritmo che riesci a tenere"]]),
    ],
  },
  {
    id: 'camminata',
    title: 'Camminata veloce in forma',
    level: 'Principiante', weeks: 6, perWeek: 3, minutes: '30–60 min',
    desc: 'Solo camminata: passo svelto, cambi di ritmo e salite. Fiato e gambe senza correre.',
    who: 'Per chi non vuole o non può ancora correre.',
    info: [{ label: 'Passo', value: 'Camminata veloce = respiro più profondo ma riesci a parlare. Tranquilla = passeggiata.' }, { label: 'Salita', value: 'Su tapis roulant pendenza 6-10%; all\'aperto cerca una strada o un sentiero in salita.' }, REPEAT, SAFETY],
    sessions: [
      ...week(1, D3, [['Camminata', "30' camminata veloce"], ['Camminata', "30' camminata veloce"], ['Camminata', "40' camminata tranquilla"]]),
      ...week(2, D3, [['Camminata', "35' camminata veloce"], ['Camminata', "6 × (2' camminata veloce / 2' camminata tranquilla)"], ['Camminata', "45' camminata tranquilla"]]),
      ...week(3, D3, [['Camminata', "40' camminata veloce"], ['Camminata', "8 × (2' camminata veloce / 2' camminata tranquilla)"], ['Camminata', "50' camminata tranquilla"]]),
      ...week(4, D3, [['Camminata', "40' camminata veloce"], ['Camminata in salita', "30' camminata in salita"], ['Camminata', "55' camminata tranquilla"]]),
      ...week(5, D3, [['Camminata', "45' camminata veloce"], ['Camminata', "10 × (2' camminata veloce / 1' camminata tranquilla)"], ['Camminata', "60' camminata tranquilla"]]),
      ...week(6, D3, [['Camminata', "45' camminata veloce"], ['Camminata in salita', "35' camminata in salita"], ['Test', "30' camminata tranquilla + 30' camminata veloce"]]),
    ],
  },
  {
    id: 'da-0-a-5',
    title: 'Da 0 a 5 km',
    level: 'Principiante', weeks: 8, perWeek: 3, minutes: '25–35 min',
    desc: 'Dalla camminata con brevi corse fino a 30 minuti di corsa continua, circa 5 km.',
    who: 'Per chi riesce a camminare 30 minuti e vuole arrivare a correre 5 km.',
    info: [WALK_WARMUP, { label: 'Ritmo', value: 'Corri lento, devi riuscire a parlare. La distanza arriva da sola: conta il tempo, non la velocità.' }, { label: 'Domenica', value: 'La camminata della domenica è facoltativa: se sei stanco, riposa.' }, REPEAT, SAFETY],
    exercises: STRENGTH.slice(0, 4),
    sessions: [
      ...[
        ["8 × (1' corsa / 1'30\" camminata)", "8 × (1' corsa / 1'30\" camminata)", "8 × (1' corsa / 1'30\" camminata)"],
        ["6 × (2' corsa / 1'30\" camminata)", "6 × (2' corsa / 1'30\" camminata)", "6 × (2' corsa / 1'30\" camminata)"],
        ["5 × (3' corsa / 1'30\" camminata)", "5 × (3' corsa / 1'30\" camminata)", "5 × (3' corsa / 1'30\" camminata)"],
        ["4 × (5' corsa / 2' camminata)", "4 × (5' corsa / 2' camminata)", "4 × (5' corsa / 2' camminata)"],
        ["3 × (8' corsa / 2' camminata)", "3 × (8' corsa / 2' camminata)", "2 × (10' corsa / 2' camminata)"],
        ["2 × (12' corsa / 2' camminata)", "2 × (12' corsa / 2' camminata)", "20' corsa continua"],
        ["20' corsa continua", "22' corsa continua", "25' corsa continua"],
        ["25' corsa continua", "20' corsa continua", null],
      ].flatMap((w, i) => [
        ...week(i + 1, D3, w.map((x, j) => (x ? ['Corsa', x] : ['Test', "30' corsa continua (i tuoi primi 5 km!)"])).slice(0, 3)),
        { week: i + 1, day: 'Domenica', type: 'Opzionale', workout: "30' camminata veloce" },
      ]),
    ],
  },
  {
    id: '5km-veloce',
    title: '5 km più veloce',
    level: 'Intermedio', weeks: 6, perWeek: 3, minutes: '30–50 min',
    desc: 'Ripetute, corsa facile e un lungo ogni settimana per abbassare il tempo sui 5 km.',
    who: 'Per chi corre già 30 minuti di fila senza fermarsi.',
    info: [RUN_WARMUP, EASY_PACE, { label: 'Settimana 4', value: 'È una settimana più leggera: serve a recuperare, non saltarla.' }, REPEAT, SAFETY],
    exercises: STRENGTH,
    sessions: [
      ...week(1, D3, [['Ripetute', "6 × (2' corsa veloce / 2' recupero)"], ['Corsa', "30' corsa facile"], ['Corsa lunga', "40' corsa lenta"]]),
      ...week(2, D3, [['Ripetute', "8 × (2' corsa veloce / 2' recupero)"], ['Corsa', "30' corsa facile. Poi rinforzo 15'"], ['Corsa lunga', "45' corsa lenta"]]),
      ...week(3, D3, [['Ripetute', "5 × (3' corsa veloce / 2' recupero)"], ['Corsa', "35' corsa facile"], ['Corsa lunga', "45' corsa lenta"]]),
      ...week(4, D3, [['Ripetute', "6 × (2' corsa veloce / 2' recupero)"], ['Corsa', "25' corsa facile. Poi rinforzo 15'"], ['Corsa lunga', "35' corsa lenta"]]),
      ...week(5, D3, [['Ripetute', "4 × (5' corsa veloce / 2' recupero)"], ['Corsa', "35' corsa facile"], ['Corsa lunga', "50' corsa lenta"]]),
      ...week(6, D3, [['Ripetute', "6 × (1' corsa veloce / 2' recupero)"], ['Corsa', "25' corsa facile"], ['Test', "30' corsa al massimo che riesci a tenere (test 5 km)"]]),
    ],
  },
  {
    id: '10km',
    title: 'Verso i 10 km',
    level: 'Intermedio', weeks: 10, perWeek: 4, minutes: '30–65 min',
    desc: 'Quattro uscite a settimana con ripetute, corsa facile, rinforzo e un lungo che cresce fino a 65 minuti.',
    who: 'Per chi corre 5 km senza fermarsi e vuole arrivare ai 10.',
    info: [RUN_WARMUP, EASY_PACE, { label: 'Settimane 4 e 8', value: 'Sono più leggere per recuperare: il corpo migliora mentre riposa.' }, REPEAT, SAFETY],
    exercises: STRENGTH,
    sessions: [
      [30, "6 × (2' corsa veloce / 2' recupero)", 25, "40' corsa lenta"],
      [30, "5 × (3' corsa veloce / 2' recupero)", 25, "45' corsa lenta"],
      [35, "4 × (4' corsa veloce / 2' recupero)", 30, "50' corsa lenta"],
      [30, "6 × (2' corsa veloce / 2' recupero)", 25, "40' corsa lenta"],
      [35, "4 × (5' corsa veloce / 2' recupero)", 30, "55' corsa lenta"],
      [40, "3 × (8' corsa veloce / 2' recupero)", 30, "60' corsa lenta"],
      [40, "5 × (5' corsa veloce / 2' recupero)", 30, "65' corsa lenta"],
      [30, "4 × (3' corsa veloce / 2' recupero)", 25, "50' corsa lenta"],
      [35, "3 × (10' corsa veloce / 3' recupero)", 30, "60' corsa lenta"],
      [25, "6 × (1' corsa veloce / 2' recupero)", 20, null],
    ].flatMap(([easy, reps, mid, long], i) => week(i + 1, D4, [
      ['Corsa', `${easy}' corsa facile`],
      ['Ripetute', reps],
      ['Corsa + pesi', `${mid}' corsa facile. Poi rinforzo 15'`],
      long ? ['Corsa lunga', long] : ['Test', "60' corsa al tuo ritmo (test 10 km)"],
    ])),
  },
  {
    id: 'mezza',
    title: 'Mezza maratona',
    level: 'Avanzato', weeks: 12, perWeek: 4, minutes: '30–120 min',
    desc: 'Corsa facile, ritmo gara, ripetute e un lungo fino a 2 ore per correre 21 km.',
    who: 'Per chi corre già 10 km e si allena con costanza da qualche mese.',
    info: [RUN_WARMUP, EASY_PACE, { label: 'Lunghi', value: 'Nei lunghi corri lento, bevi e prova quello che mangerai in gara. Settimane 4, 8 e 11 più leggere.' }, REPEAT, SAFETY],
    exercises: STRENGTH,
    sessions: [
      [40, "6 × (3' corsa veloce / 2' recupero)", 40, "70' corsa lenta"],
      [45, "10' corsa facile + 15' ritmo gara + 10' corsa facile", 40, "80' corsa lenta"],
      [45, "5 × (5' corsa veloce / 2' recupero)", 45, "90' corsa lenta"],
      [35, "6 × (2' corsa veloce / 2' recupero)", 35, "75' corsa lenta"],
      [50, "10' corsa facile + 20' ritmo gara + 10' corsa facile", 45, "95' corsa lenta"],
      [50, "4 × (8' corsa veloce / 2' recupero)", 45, "100' corsa lenta"],
      [50, "10' corsa facile + 25' ritmo gara + 10' corsa facile", 45, "110' corsa lenta"],
      [40, "6 × (3' corsa veloce / 2' recupero)", 35, "85' corsa lenta"],
      [50, "3 × (10' corsa veloce / 3' recupero)", 45, "115' corsa lenta"],
      [50, "10' corsa facile + 30' ritmo gara + 10' corsa facile", 45, "120' corsa lenta"],
      [40, "5 × (4' corsa veloce / 2' recupero)", 35, "90' corsa lenta"],
      [30, "6 × (1' corsa veloce / 2' recupero)", 25, null],
    ].flatMap(([easy, quality, mid, long], i) => week(i + 1, D4, [
      ['Corsa', `${easy}' corsa facile`],
      ['Ripetute', quality],
      ['Corsa + pesi', `${mid}' corsa facile. Poi rinforzo 15'`],
      long ? ['Corsa lunga', long] : ['Test', "2h corsa a ritmo gara (mezza maratona, 21,1 km)"],
    ])),
  },
  {
    id: 'mantenimento-facile',
    title: 'Mantenimento facile',
    level: 'Principiante', weeks: 4, perWeek: 3, minutes: '30–40 min',
    desc: 'Per restare in forma dopo i primi 5 km: corse facili e un po\' di varietà, senza obiettivi di gara.',
    who: 'Per chi ha finito "Da 0 a 5 km" o corre 30 minuti di fila.',
    info: [WALK_WARMUP, { label: 'Ritmo', value: 'Tutto facile: devi riuscire a parlare. Conta la costanza, non la velocità.' }, { label: 'Si ripete', value: 'Finite le 4 settimane, tocca "Crea il successivo" per ricominciare da capo.' }, SAFETY],
    exercises: STRENGTH.slice(0, 4),
    sessions: [
      ['30\' corsa facile', '5 × (4\' corsa / 1\' camminata)', '35\' corsa facile'],
      ['30\' corsa facile', '30\' corsa facile. Poi rinforzo 10\'', '35\' corsa facile'],
      ['30\' corsa facile', '6 × (1\' corsa svelta / 2\' corsa lenta)', '40\' corsa facile'],
      ['25\' corsa facile', '30\' corsa facile. Poi rinforzo 10\'', '30\' corsa facile'],
    ].flatMap((w, i) => week(i + 1, D3, w.map(x => [/rinforzo/.test(x) ? 'Corsa + pesi' : 'Corsa', x]))),
  },
  {
    id: 'mantenimento',
    title: 'Mantenimento: 3 corse a settimana',
    level: 'Intermedio', weeks: 4, perWeek: 3, minutes: '30–60 min',
    desc: 'Una corsa facile, una con cambi di ritmo e un lungo: il minimo per non perdere la forma.',
    who: 'Per chi corre 5–10 km e vuole restare in forma tra un obiettivo e l\'altro.',
    info: [RUN_WARMUP, EASY_PACE, { label: 'Si ripete', value: 'Finite le 4 settimane, tocca "Crea il successivo" per ricominciare. La settimana 4 è più leggera.' }, SAFETY],
    exercises: STRENGTH,
    sessions: [
      ['35\' corsa facile', '6 × (2\' corsa veloce / 2\' recupero)', '50\' corsa lenta'],
      ['35\' corsa facile. Poi rinforzo 15\'', '10\' corsa facile + 15\' ritmo gara + 10\' corsa facile', '55\' corsa lenta'],
      ['40\' corsa facile', '5 × (3\' corsa veloce / 2\' recupero)', '60\' corsa lenta'],
      ['30\' corsa facile. Poi rinforzo 15\'', '8 × (1\' corsa veloce / 1\' recupero)', '45\' corsa lenta'],
    ].flatMap((w, i) => week(i + 1, D3, [
      [/rinforzo/.test(w[0]) ? 'Corsa + pesi' : 'Corsa', w[0]], ['Ripetute', w[1]], ['Corsa lunga', w[2]],
    ])),
  },
  {
    id: 'corsa-rinforzo',
    title: 'Corsa + rinforzo',
    level: 'Intermedio', weeks: 6, perWeek: 4, minutes: '30–45 min',
    desc: 'Due corse e due attività di rinforzo a corpo libero a settimana: gambe e schiena più forti, meno acciacchi.',
    who: 'Per chi corre già 30 minuti e vuole irrobustirsi, anche per prevenire dolori.',
    info: [
      { label: 'Rinforzo', value: 'Fai gli esercizi della scheda "Esercizi" in giro: tutti di fila, poi riposo 1-2 minuti e ricominci.' },
      { label: 'Riscaldamento', value: "5' di camminata o corsa lenta prima; 5' di camminata + stretching dopo." },
      EASY_PACE, REPEAT, SAFETY,
    ],
    exercises: STRENGTH,
    sessions: [
      [30, '2 giri', "5 × (3' corsa veloce / 2' recupero)", '2 giri'],
      [30, '2 giri', "6 × (3' corsa veloce / 2' recupero)", '3 giri'],
      [35, '3 giri', "4 × (5' corsa veloce / 2' recupero)", '3 giri'],
      [30, '2 giri', "6 × (2' corsa veloce / 2' recupero)", '2 giri'],
      [35, '3 giri', "3 × (8' corsa veloce / 2' recupero)", '3 giri'],
      [40, '3 giri', "10' corsa facile + 20' ritmo gara + 5' corsa facile", '3 giri'],
    ].flatMap(([easy, r1, run2, r2], i) => week(i + 1, D4, [
      ['Corsa', `${easy}' corsa facile`],
      ['Pesi', `${r1 === '2 giri' ? 20 : 30}' rinforzo (${r1} degli esercizi)`],
      ['Ripetute', run2],
      ['Pesi', `${r2 === '2 giri' ? 20 : 30}' rinforzo (${r2} degli esercizi)`],
    ])),
  },
  {
    id: 'mantenimento-avanzato',
    title: 'Mantenimento avanzato',
    level: 'Avanzato', weeks: 4, perWeek: 4, minutes: '40–90 min',
    desc: 'Quattro uscite con ritmo, ripetute e un lungo fino a 90 minuti: resti pronto per la prossima gara.',
    who: 'Per chi ha finito una mezza maratona o corre 4 volte a settimana.',
    info: [RUN_WARMUP, EASY_PACE, { label: 'Si ripete', value: 'Finite le 4 settimane, tocca "Crea il successivo" per ricominciare. La settimana 4 è più leggera.' }, SAFETY],
    exercises: STRENGTH,
    sessions: [
      [45, "6 × (3' corsa veloce / 2' recupero)", 40, "75' corsa lenta"],
      [45, "10' corsa facile + 20' ritmo gara + 10' corsa facile", 40, "85' corsa lenta"],
      [50, "4 × (6' corsa veloce / 2' recupero)", 45, "90' corsa lenta"],
      [40, "8 × (1' corsa veloce / 1' recupero)", 35, "60' corsa lenta"],
    ].flatMap(([easy, q, mid, long], i) => week(i + 1, D4, [
      ['Corsa', `${easy}' corsa facile`], ['Ripetute', q], ['Corsa + pesi', `${mid}' corsa facile. Poi rinforzo 15'`], ['Corsa lunga', long],
    ])),
  },
];

export const findTemplate = (id) => TEMPLATES.find(t => t.id === id) || null;

/** Durata dei piani in attività: { sessions, weeks } */
export function templateStats(t) {
  return { sessions: t.sessions.length, weeks: new Set(t.sessions.map(s => s.week)).size };
}

/** Modello → piano da salvare (tutto da fare). */
export function buildTemplate(t, now = Date.now()) {
  const pad = (i) => String(i).padStart(3, '0');
  const rec = { title: t.title.slice(0, LIMITS.title), createdAt: now, updatedAt: now, source: 'consigliato', sessions: {} };
  [...t.sessions]
    .map((s, i) => ({ ...s, i }))
    .sort((a, b) => a.week - b.week || a.i - b.i)
    .forEach((s, i) => { rec.sessions['s' + pad(i)] = { order: i, week: s.week, day: s.day, type: s.type, workout: s.workout, done: false }; });
  if (t.info?.length) rec.info = Object.fromEntries(t.info.map((it, i) => ['i' + pad(i), { order: i, label: it.label, value: it.value }]));
  if (t.exercises?.length) rec.exercises = Object.fromEntries(t.exercises.map((e, i) => ['e' + pad(i), { order: i, ...e }]));
  return rec;
}
