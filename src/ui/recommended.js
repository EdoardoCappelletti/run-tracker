// recommended.js — creare un piano da un piano consigliato (dal foglio "Nuovo piano" o da un piano finito).
import { state } from '../utils/state.js';
import { toast } from '../utils/dom.js';
import { findTemplate, buildTemplate } from '../logic/templates.js';
import { newPlanChooser } from './planForms.js';

/** Crea il piano consigliato `id` (tutto da fare) e lo apre con navigate(planId). */
export async function useTemplate(id, navigate) {
  const t = findTemplate(id);
  if (!t) return;
  try {
    const planId = await state.store.createPlan(buildTemplate(t));
    toast(`“${t.title}” aggiunto ai tuoi piani`, 'ok');
    navigate(planId);
  } catch (err) {
    console.error(err);
    toast('Creazione non riuscita: ' + (err.message || err), 'error');
  }
}

/** Apre direttamente l'elenco dei piani consigliati. */
export async function chooseRecommended(navigate) {
  const choice = await newPlanChooser({ pickFile: () => {}, start: 'recommended' });
  if (choice?.template) await useTemplate(choice.template, navigate);
}
