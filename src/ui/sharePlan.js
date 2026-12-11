// sharePlan.js — condividere un piano con un link (WhatsApp, altre app, copia) e riceverlo.
// Chi condivide: "Condividi" nel menu del piano → link (sempre lo stesso per quel piano; riaprendo si aggiorna).
// Chi riceve: apre il link → (accede o si registra) → anteprima → "Aggiungi ai miei piani" (copia tutta da fare).
import { state } from '../utils/state.js';
import { esc, icon, toast } from '../utils/dom.js';
import { openCustom } from './dialogs.js';
import {
  newShareId, shareUrl, shareIdFromHash, senderName, shareRecord, shareSummary, planFromShare, shareMessage,
} from '../logic/share.js';

const PENDING = 'run-tracker:pending-share';
const SITE = 'https://run-tracker.web.app';
const origin = () => (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? location.origin : SITE);

// ── chi condivide ───────────────────────────────────────────────

export function sharePlan(planId) {
  const plan = state.plans?.[planId];
  if (!plan) return;
  if (state.store?.mode !== 'firebase') { toast('La condivisione funziona solo con Firebase configurato.', 'error'); return; }
  return openCustom((body, close) => {
    let shareId = plan.shareId || null;

    const intro = () => {
      body.innerHTML = `
        <h2 class="sheet-title">Condividi il piano</h2>
        <p class="sheet-msg"><strong>${esc(plan.title)}</strong></p>
        <ul class="share-what">
          <li>${icon('check')}<span>Chi apre il link riceve una <strong>copia</strong> del piano: settimane, attività, promemoria ed esercizi.</span></li>
          <li>${icon('lock')}<span>I tuoi progressi restano privati: attività fatte, fatica, km, tempi e note non vengono condivisi.</span></li>
        </ul>
        <div class="sheet-actions">
          <button class="btn ghost" type="button" data-x="cancel">Annulla</button>
          <button class="btn primary" type="button" data-x="go">${icon('link')} Crea il link</button>
        </div>`;
      body.querySelector('[data-x="cancel"]').onclick = () => close();
      body.querySelector('[data-x="go"]').onclick = publish;
    };

    const busy = () => {
      body.innerHTML = `<h2 class="sheet-title">Condividi il piano</h2><p class="sheet-msg mute share-busy">Preparo il link…</p>`;
    };

    const failed = (err) => {
      body.innerHTML = `
        <h2 class="sheet-title">Condividi il piano</h2>
        <p class="form-error" role="alert">${esc(err?.message || 'Non sono riuscito a creare il link.')}</p>
        <div class="sheet-actions">
          <button class="btn ghost" type="button" data-x="cancel">Chiudi</button>
          <button class="btn primary" type="button" data-x="retry">Riprova</button>
        </div>`;
      body.querySelector('[data-x="cancel"]').onclick = () => close();
      body.querySelector('[data-x="retry"]').onclick = publish;
    };

    // crea (o aggiorna con il piano di adesso) la copia pubblica, poi mostra il link
    async function publish() {
      busy();
      const id = shareId || newShareId();
      try {
        await state.store.saveShare(id, shareRecord(state.plans?.[planId] || plan, senderName(state.user)));
        if (plan.shareId !== id) await state.store.updatePlan(planId, { shareId: id });
        shareId = id;
        ready();
      } catch (err) {
        console.error(err);
        failed(err);
      }
    }

    const ready = () => {
      const url = shareUrl(origin(), shareId);
      const msg = shareMessage(plan.title, url);
      const canShare = typeof navigator.share === 'function';
      body.innerHTML = `
        <h2 class="sheet-title">Link pronto</h2>
        <p class="sheet-msg">Mandalo a chi vuoi: aprendolo potrà aggiungere <strong>${esc(plan.title)}</strong> ai suoi piani.</p>
        <div class="share-link">
          <input type="text" readonly value="${esc(url)}" aria-label="Link del piano" data-x="url">
        </div>
        <div class="share-btns">
          <a class="btn wa big" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" data-x="wa">${icon('chat')} WhatsApp</a>
          ${canShare ? `<button class="btn ghost big" type="button" data-x="native">${icon('share')} Altre app</button>` : ''}
          <button class="btn ghost big" type="button" data-x="copy">${icon('copy')} Copia link</button>
        </div>
        <p class="share-note mute">Il link mostra il piano com'è adesso. Se poi lo modifichi, riapri Condividi: il link resta lo stesso e si aggiorna.</p>
        <div class="sheet-actions share-foot">
          <button class="link-btn danger-text" type="button" data-x="stop">Smetti di condividere</button>
          <button class="btn primary" type="button" data-x="done">Fatto</button>
        </div>`;
      const input = body.querySelector('[data-x="url"]');
      input.onfocus = () => input.select();
      body.querySelector('[data-x="done"]').onclick = () => close();
      body.querySelector('[data-x="copy"]').onclick = async () => {
        try { await navigator.clipboard.writeText(url); toast('Link copiato', 'ok'); }
        catch { input.focus(); input.select(); toast('Tieni premuto il link per copiarlo'); }
      };
      body.querySelector('[data-x="native"]')?.addEventListener('click', async () => {
        try { await navigator.share({ title: plan.title, text: shareMessage(plan.title, '').replace(/\s*👉\s*$/, ''), url }); }
        catch { /* annullato */ }
      });
      body.querySelector('[data-x="stop"]').onclick = async () => {
        try {
          await state.store.deleteShare(shareId);
          await state.store.updatePlan(planId, { shareId: null });
          close();
          toast('Condivisione tolta: il link non funziona più.');
        } catch (err) { toast(err?.message || String(err), 'error'); }
      };
    };

    if (shareId) publish(); else intro();
  });
}

// ── chi riceve ──────────────────────────────────────────────────

/** Se l'indirizzo è un link di condivisione, lo ricorda (anche durante registrazione/accesso) e pulisce l'indirizzo. */
export function captureShareLink() {
  const id = shareIdFromHash(location.hash);
  if (!id) return false;
  try { localStorage.setItem(PENDING, id); } catch { /* niente spazio */ }
  history.replaceState(null, '', location.pathname + location.search + '#/');
  return true;
}

export const hasPendingShare = () => { try { return !!localStorage.getItem(PENDING); } catch { return false; } };

let importing = false;

/** Con l'utente dentro e i piani caricati: mostra il piano ricevuto e, se confermato, lo aggiunge. */
export async function importPendingShare(openPlan) {
  let id = null;
  try { id = localStorage.getItem(PENDING); } catch { id = null; }
  if (!id || importing || !state.user || !state.plansLoaded) return;
  importing = true;
  try {
    let share;
    try { share = await state.store.getShare(id); }
    catch (err) { toast('Non riesco ad aprire il piano condiviso: ' + (err?.message || err), 'error'); return; }   // resta in attesa: si riprova al prossimo avvio
    localStorage.removeItem(PENDING);
    if (!share) { toast('Questo link non funziona più: chi l’ha mandato ha tolto la condivisione.', 'error'); return; }
    if (share.owner === state.user.uid) { toast('È un tuo piano: il link funziona, mandalo pure.', 'ok'); return; }
    const rec = planFromShare(share);
    if (!rec) { toast('Il piano condiviso è vuoto.', 'error'); return; }
    const sum = shareSummary(share);
    const again = Object.values(state.plans || {}).some(p => p?.sharedFrom === id);
    const ok = await openCustom((body, done) => {
      body.innerHTML = `
        <p class="share-eyebrow">${icon('share')} Piano condiviso${sum.from ? ` da <strong>${esc(sum.from)}</strong>` : ''}</p>
        <h2 class="sheet-title">${esc(sum.title)}</h2>
        <p class="sheet-msg">${sum.weeks} ${sum.weeks === 1 ? 'settimana' : 'settimane'} · ${sum.sessions} ${sum.sessions === 1 ? 'attività' : 'attività'}</p>
        <p class="mute">Aggiungilo ai tuoi piani: ricevi una copia tutta da fare, solo tua, che puoi modificare come vuoi.</p>
        ${again ? '<p class="share-note">Lo hai già aggiunto: aggiungendolo di nuovo avrai una seconda copia.</p>' : ''}
        <div class="sheet-actions">
          <button class="btn ghost" type="button" data-x="no">No, grazie</button>
          <button class="btn primary" type="button" data-x="yes">${icon('plus')} Aggiungi</button>
        </div>`;
      body.querySelector('[data-x="no"]').onclick = () => done(false);
      body.querySelector('[data-x="yes"]').onclick = () => done(true);
    });
    if (!ok) return;
    const newId = await state.store.createPlan({ ...rec, sharedFrom: id });
    toast(`“${rec.title}” aggiunto ai tuoi piani`, 'ok');
    openPlan?.(newId);
  } catch (err) {
    console.error(err);
    toast('Non sono riuscito ad aggiungere il piano: ' + (err?.message || err), 'error');
  } finally {
    importing = false;
  }
}
