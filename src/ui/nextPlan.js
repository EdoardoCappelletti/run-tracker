// nextPlan.js — "Crea il successivo" a piano completato: copia senza progressi col nome che continua
// la serie (Mese 1 → Mese 2), la apre in modifica per cambiare gli allenamenti.
import { state } from '../utils/state.js';
import { toast } from '../utils/dom.js';
import { askText } from './dialogs.js';
import { duplicatePlanRecord, nextPlanTitle } from '../logic/planEdit.js';

export async function createNextPlan(plan) {
  if (!plan) return;
  const t = await askText({ title: 'Piano successivo', label: 'Nome', value: nextPlanTitle(plan.title), ok: 'Crea' });
  if (!t) return;
  try {
    const id = await state.store.createPlan(duplicatePlanRecord(plan, t));
    state.openInEdit = true;
    location.hash = '#/piano/' + encodeURIComponent(id);
    toast('Creato: cambia gli allenamenti che vuoi, poi tocca “Fine”', 'ok');
  } catch (err) {
    console.error(err);
    toast('Creazione non riuscita: ' + (err.message || err), 'error');
  }
}
