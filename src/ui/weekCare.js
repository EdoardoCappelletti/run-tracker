// weekCare.js — due aiuti per allenarsi in modo sicuro e flessibile:
// 1) avviso quando il carico della settimana sale troppo in fretta (riga in home + avviso quando lo superi);
// 2) "Ripeti la settimana?" quando la settimana appena chiusa ha 2 o più attività saltate.
import { state } from '../utils/state.js';
import { esc, icon, toast } from '../utils/dom.js';
import { diaryEntries, loadCheck, repeatOffer, LOAD_PCT } from '../logic/planStats.js';
import { repeatWeekUpdates } from '../logic/planEdit.js';
import { formatDistance, formatDuration } from '../logic/csvPlan.js';

const amount = (c, v) => (c.what === 'km' ? `${formatDistance(v)} km` : formatDuration(Math.round(v)));

/** Riga di avviso in home (solo se la settimana è oltre la soglia). */
export function loadLine(plans) {
  const c = loadCheck(diaryEntries(plans));
  if (!c?.over) return '';
  return `
        <p class="load-warn" role="note">${icon('flame')}<span><strong>Carico in forte aumento:</strong> ${amount(c, c.value)} questa settimana, +${c.pct}% rispetto alla tua media (${amount(c, c.avg)}). Valuta un’attività più leggera.</span></p>`;
}

/** Da chiamare prima di salvare un'attività: ritorna una funzione che, dopo, avvisa se hai appena superato la soglia. */
export function watchLoad() {
  const before = loadCheck(diaryEntries(state.plans));
  return () => {
    const after = loadCheck(diaryEntries(state.plans));
    if (after?.over && !before?.over) {
      toast(`⚠️ Questa settimana ${amount(after, after.value)}: +${after.pct}% rispetto alla tua media (${amount(after, after.avg)}). Aumentare di oltre il ${LOAD_PCT}% espone a infortuni: valuta un’attività più leggera.`, 'record');
    }
  };
}

/** Riquadro "Ripeti la settimana?" ('' se non serve). */
export function repeatOfferBox(planId, plan) {
  const o = repeatOffer(plan);
  if (!o) return '';
  return `
        <div class="repeat-offer" role="group" aria-label="Ripetere la settimana ${o.week}?">
          <p>${icon('repeat')}<span>Nella <strong>settimana ${o.week}</strong> hai saltato ${o.skipped} attività. Vuoi ripeterla prima di andare avanti?</span></p>
          <div class="repeat-offer-btns">
            <button class="btn primary small" type="button" data-act="repeat-offer" data-plan="${esc(planId)}" data-week="${o.week}">Ripeti la settimana ${o.week}</button>
            <button class="btn ghost small" type="button" data-act="repeat-dismiss" data-plan="${esc(planId)}" data-week="${o.week}">Vado avanti</button>
          </div>
        </div>`;
}

/** Gestisce i due pulsanti del riquadro. Ritorna true se il clic era suo. */
export async function onRepeatOffer(btn) {
  const act = btn?.dataset.act;
  if (act !== 'repeat-offer' && act !== 'repeat-dismiss') return false;
  const planId = btn.dataset.plan, week = parseInt(btn.dataset.week, 10), plan = state.plans?.[planId];
  if (!plan) return true;
  const write = (u) => state.store.updatePlan(planId, u);
  btn.disabled = true;
  try {
    if (act === 'repeat-dismiss') {
      await write({ repeatDismissed: week });
      toast('Va bene, si va avanti', '', { label: 'Annulla', run: () => write({ repeatDismissed: plan.repeatDismissed ?? null }) });
      return true;
    }
    const r = repeatWeekUpdates(plan, week);
    if (r.error) { toast(r.error, 'error'); btn.disabled = false; return true; }
    await write({ ...r.updates, repeatDismissed: week });
    toast(`Settimana ${week} ripetuta: la rifai come settimana ${r.newWeek}`, 'ok', { label: 'Annulla', run: () => write({ ...r.undo, repeatDismissed: plan.repeatDismissed ?? null }) });
  } catch (err) { btn.disabled = false; toast('Salvataggio non riuscito: ' + (err.message || err), 'error'); }
  return true;
}
