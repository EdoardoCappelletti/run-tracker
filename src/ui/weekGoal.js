// weekGoal.js — obiettivo della settimana (km, uscite o minuti, da lunedì a domenica) in home.
// Riquadro con barra che si riempie; foglio per sceglierlo; avviso quando lo si raggiunge.
import { openCustom } from './dialogs.js';
import { esc, icon, toast } from '../utils/dom.js';
import { state } from '../utils/state.js';
import { GOAL_TYPES, goalProgress, weekGoal, recentWeeklyAverage, goalWrite, todayIso } from '../logic/planStats.js';
import { formatDistance, formatDuration, parseDistance } from '../logic/csvPlan.js';

const WD = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];
const typeOf = (id) => GOAL_TYPES.find(t => t.id === id) || GOAL_TYPES[0];

/** Valore leggibile: "7,5 km", "3 uscite", "1 h 30". */
export function goalValue(type, v, withUnit = true) {
  if (type === 'km') return formatDistance(v) + (withUnit ? ' km' : '');
  if (type === 'min') return withUnit ? formatDuration(v) : String(v);
  return withUnit ? `${v} ${v === 1 ? 'uscita' : 'uscite'}` : String(v);
}

/** Riquadro in home (o il pulsante per impostarlo). */
export function goalCard(plans) {
  const g = goalProgress(plans);
  if (!g) return '';
  const { goal, value, left, pct, reached, daysLeft, week } = g;
  const total = goal.type === 'min' ? `${goalValue('min', value)} <span class="goal-of">di ${goalValue('min', goal.value)}</span>`
    : `${goalValue(goal.type, value, false)} <span class="goal-of">/ ${goalValue(goal.type, goal.value)}</span>`;
  const today = todayIso();
  const dots = WD.map((l, i) => {
    const d = new Date(week.from + 'T12:00:00'); d.setDate(d.getDate() + i);
    const iso = todayIso(d);
    const on = week.days.includes(iso);
    return `<span class="goal-day${on ? ' on' : ''}${iso === today ? ' today' : ''}" title="${on ? 'Allenamento' : ''}">${l}</span>`;
  }).join('');
  const sub = reached
    ? '<strong>Obiettivo raggiunto!</strong>'
    : `Mancano <strong>${goalValue(goal.type, left)}</strong> · ${daysLeft === 1 ? 'ultimo giorno' : `${daysLeft} giorni`}`;
  return `
      <section class="goal-card${reached ? ' reached' : ''}" aria-label="Obiettivo della settimana">
        <div class="goal-head">
          <span class="year-label">${icon('target')} Questa settimana</span>
          <button class="link-btn goal-edit" type="button" data-act="goal">Modifica</button>
        </div>
        <p class="goal-main">${total}</p>
        <div class="goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${pct}% dell'obiettivo"><span style="width:${pct}%"></span></div>
        <div class="goal-foot"><p class="goal-sub">${reached ? icon('trophy') + ' ' : ''}${sub}</p><div class="goal-days" aria-hidden="true">${dots}</div></div>
      </section>`;
}

/** Foglio per scegliere, cambiare o togliere l'obiettivo. */
export async function editGoal() {
  const cur = weekGoal(state.plans);
  const avg = recentWeeklyAverage(state.plans);
  let type = cur?.type || 'km';
  const vals = Object.fromEntries(GOAL_TYPES.map(t => [t.id, cur?.type === t.id ? cur.value : t.def]));
  const res = await openCustom((body, done) => {
    const draw = () => {
      const t = typeOf(type);
      const a = type === 'km' ? avg.km : type === 'min' ? avg.min : avg.sessions;
      const sugg = type === 'km' ? Math.max(1, Math.round(a * 1.1)) : type === 'min' ? Math.max(15, Math.round(a * 1.1 / 15) * 15) : Math.max(1, Math.round(a));
      body.innerHTML = `
        <h2 class="sheet-title">Obiettivo della settimana</h2>
        <p class="mute x-intro">Da lunedì a domenica, contando tutte le sedute fatte: dei piani e fuori piano.</p>
        <fieldset class="field"><legend class="field-label">Cosa vuoi contare</legend>
          <div class="f-chips">${GOAL_TYPES.map(g => `<button type="button" class="chip${g.id === type ? ' on' : ''}" data-type="${g.id}" aria-pressed="${g.id === type}">${esc(g.label)}</button>`).join('')}</div>
        </fieldset>
        <div class="field goal-field"><span class="field-label">Obiettivo</span>
          <div class="stepper">
            <button type="button" class="icon-btn" data-step="-1" aria-label="Meno">−</button>
            <input name="value" inputmode="decimal" autocomplete="off" value="${esc(String(vals[type]).replace('.', ','))}" aria-label="Obiettivo in ${esc(t.unit)}">
            <span class="stepper-unit">${esc(t.unit)}</span>
            <button type="button" class="icon-btn" data-step="1" aria-label="Più">+</button>
          </div>
          ${a > 0 ? `<p class="goal-hint">Nelle ultime 4 settimane: in media <strong>${goalValue(type, type === 'km' ? avg.km : type === 'min' ? avg.min : avg.sessions)}</strong> a settimana.
            ${sugg !== vals[type] ? `<button class="link-btn" type="button" data-sugg="${sugg}">Usa ${goalValue(type, sugg)}</button>` : ''}</p>` : ''}
        </div>
        <p class="form-error" role="alert" hidden></p>
        <div class="sheet-actions">
          ${cur ? '<button class="btn ghost danger-text" type="button" data-x="off">Togli obiettivo</button>' : '<button class="btn ghost" type="button" data-x="cancel">Annulla</button>'}
          <button class="btn primary" type="button" data-x="ok">Salva</button>
        </div>`;
    };
    const input = () => body.querySelector('[name=value]');
    const read = () => { const v = parseDistance(input().value); return Number.isFinite(v) ? v : NaN; };
    body.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.type) { const v = read(); if (v > 0) vals[type] = v; type = b.dataset.type; draw(); return; }
      if (b.dataset.step) {
        const t = typeOf(type);
        const v = read();
        const next = Math.min(t.max, Math.max(t.step, (Number.isFinite(v) ? Math.round(v / t.step) * t.step : t.def) + t.step * +b.dataset.step));
        vals[type] = next; input().value = String(next).replace('.', ',');
        return;
      }
      if (b.dataset.sugg) { vals[type] = +b.dataset.sugg; draw(); return; }
      if (b.dataset.x === 'cancel') done(null);
      if (b.dataset.x === 'off') done({ off: true });
      if (b.dataset.x === 'ok') {
        const t = typeOf(type), v = read();
        const err = body.querySelector('.form-error');
        if (!(v > 0) || v > t.max) { err.textContent = `Scrivi un numero tra 1 e ${t.max}.`; err.hidden = false; input().focus(); return; }
        done({ type, value: type === 'km' ? Math.round(v * 10) / 10 : Math.round(v) });
      }
    });
    body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.name === 'value') { e.preventDefault(); body.querySelector('[data-x=ok]').click(); } });
    draw();
  });
  if (!res) return;
  const w = goalWrite(state.plans, res.off ? null : res);
  if (!w) return;
  try {
    if (w.create) await state.store.createPlan(w.create);
    else await state.store.updatePlan(w.planId, w.updates);
  } catch (err) {
    toast('Salvataggio non riuscito: ' + (err.message || err), 'error');
    return;
  }
  toast(res.off ? 'Obiettivo tolto' : `Obiettivo: ${goalValue(res.type, res.value)} a settimana`, 'ok');
}

/** Da chiamare prima di segnare una seduta: ritorna una funzione che, dopo, avvisa se l'obiettivo è stato appena raggiunto. */
export function watchGoal() {
  const before = goalProgress(state.plans);
  return () => {
    const after = goalProgress(state.plans);
    if (after?.reached && before && !before.reached && after.goal.type === before.goal.type) {
      toast(`🎯 Obiettivo della settimana raggiunto: ${goalValue(after.goal.type, after.goal.value)}!`, 'record');
    }
  };
}
