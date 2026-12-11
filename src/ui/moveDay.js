// moveDay.js — "Sposta": porta un'attività da fare a un altro giorno della stessa settimana con un tocco.
import { state } from '../utils/state.js';
import { esc, toast } from '../utils/dom.js';
import { openCustom } from './dialogs.js';
import { DAYS, DAY_SHORT, moveToDayUpdates } from '../logic/planEdit.js';

/** Apre il foglio dei giorni e salva subito il giorno scelto (con Annulla). */
export async function moveSessionDay(planId, sid) {
  const plan = state.plans?.[planId], s = plan?.sessions?.[sid];
  if (!s) return;
  const cur = DAYS.findIndex(d => d.toLowerCase() === String(s.day || '').trim().toLowerCase());
  const day = await openCustom((body, done) => {
    body.innerHTML = `
      <h2 class="sheet-title">Sposta a un altro giorno</h2>
      <p class="mute x-intro">Sett. ${esc(s.week ?? 1)} · ${esc(s.type || 'Attività')}${s.day ? ` · ora ${esc(s.day)}` : ''}. Scegli il nuovo giorno: le altre attività della settimana restano dove sono.</p>
      <div class="move-days" role="group" aria-label="Nuovo giorno">
        ${DAYS.map((d, i) => `<button class="move-day${i === cur ? ' on' : ''}" type="button" data-day="${d}"${i === cur ? ' aria-current="true" disabled' : ''}>
          <strong>${DAY_SHORT[i]}</strong><span>${d}</span></button>`).join('')}
      </div>
      <div class="sheet-actions"><button class="btn ghost" type="button" data-x="no">Annulla</button></div>`;
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-day]');
      if (b) return done(b.dataset.day);
      if (e.target.closest('[data-x="no"]')) done(null);
    });
    setTimeout(() => { if (body.contains(document.activeElement) && document.activeElement.matches('.move-day')) body.querySelector('[data-x="no"]')?.focus({ preventScroll: true }); }, 0);
  });
  if (!day) return;
  const { updates, back } = moveToDayUpdates(state.plans?.[planId], sid, day);
  if (!Object.keys(updates).length) return;
  const write = (u) => state.store.updatePlan(planId, u);
  try {
    await write(updates);
    toast(`Spostata a ${day}: ${s.type || 'attività'}`, 'ok', { label: 'Annulla', run: () => write(back) });
  } catch (err) { toast('Salvataggio non riuscito: ' + (err.message || err), 'error'); }
}
