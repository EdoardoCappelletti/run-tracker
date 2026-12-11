// app.js — entry point: sceglie l'archivio (Firebase o locale), segue l'accesso, instrada tra home e piano.
// Indirizzi: #/ (home) e #/piano/{id}
import { FIREBASE_CONFIG } from './config.js';
import { state } from './src/utils/state.js';
import { $, hydrateIcons, toast } from './src/utils/dom.js';
import { applyTheme, toggleTheme, watchSystemTheme } from './src/utils/theme.js';
import { LocalStore } from './src/data/LocalStore.js';
import { initHome, renderHome, renderAuth, plansErrorMessage } from './src/views/home.js';
import { authMessage, isCancelled } from './src/ui/authForms.js';
import { initPlan, renderPlan, flushPending } from './src/views/plan.js';
import { resumeTimer } from './src/ui/timer.js';
import { initDiary, renderDiary } from './src/views/diary.js';
import { initProfile, renderProfile } from './src/views/profile.js';
import { initAccountMenu } from './src/ui/accountMenu.js';
import { maybeStartTour, startTour } from './src/ui/tour.js';
import { captureShareLink, hasPendingShare, importPendingShare } from './src/ui/sharePlan.js';

// Versione del sito: alzarla a OGNI pubblicazione insieme a CACHE in sw.js (sw.js cambiato = aggiornamento automatico)
export const APP_VERSION = '2026.12.11-43';

applyTheme();
watchSystemTheme();
hydrateIcons();

async function createStore() {
  // ?locale su localhost: salvataggio nel browser anche con Firebase configurato (sviluppo e test)
  const forceLocal = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('locale');
  if (!FIREBASE_CONFIG?.apiKey || forceLocal) return new LocalStore();
  try {
    const { FirebaseStore } = await import('./src/data/FirebaseStore.js');
    return new FirebaseStore(FIREBASE_CONFIG);
  } catch (err) {
    // Niente ripiego sul salvataggio locale: i dati finirebbero in un posto che non si sincronizza mai.
    // Succede solo se i file di Firebase non sono mai stati scaricati (primo avvio senza rete).
    console.error('Firebase non disponibile', err);
    return null;
  }
}

function showBootError() {
  document.body.classList.remove('booting');
  $('#view-home').innerHTML = `
    <section class="auth-panel boot-error">
      <h1>Serve la connessione</h1>
      <p class="lead">Per il primo avvio Run Tracker deve scaricare alcuni file. Collegati a internet e riprova: dopo funziona anche senza rete.</p>
      <div class="auth-actions"><button class="btn primary big" type="button" onclick="location.reload()">Riprova</button></div>
    </section>`;
}

/** Indicatore in alto: "Offline · 2 da sincronizzare" / "Sincronizzo…"; avviso quando la coda si svuota. */
function watchSync(store) {
  // Sincronizzazione silenziosa: niente avvisi a ogni modifica. Si vede solo "Offline"
  // e, se online la coda resta bloccata oltre 8 s, "Sincronizzo…".
  const pill = $('#sync-pill');
  let slowTimer = null, last = { online: true, pending: 0 };
  const show = (slow) => {
    const { online, pending } = last;
    const label = !online ? `Offline${pending ? ` · ${pending} da sincronizzare` : ''}`
      : slow && pending ? `Sincronizzo ${pending}…` : '';
    const short = !online ? `Offline${pending ? ` · ${pending}` : ''}` : slow && pending ? `Sync ${pending}…` : '';
    pill.innerHTML = label ? `<span class="pill-long">${label}</span><span class="pill-short" aria-hidden="true">${short}</span>` : '';
    pill.title = label;
    pill.hidden = !label;
    pill.classList.toggle('offline', !online);
  };
  store.onStatus((st) => {
    last = st;
    if (st.online && st.pending) { if (!slowTimer) slowTimer = setTimeout(() => { slowTimer = null; show(true); }, 8000); }
    else { clearTimeout(slowTimer); slowTimer = null; }
    show(false);
  });
}

// ── routing ─────────────────────────────────────────────────────

function parseRoute() {
  if (/^#\/diario\/?$/.test(location.hash)) return { view: 'diary', planId: null };
  if (/^#\/profilo\/?$/.test(location.hash)) return { view: 'profile', planId: null };
  const m = location.hash.match(/^#\/piano\/([^/?#]+)/);
  return m ? { view: 'plan', planId: decodeURIComponent(m[1]) } : { view: 'home', planId: null };
}

function openPlan(id) { location.hash = '#/piano/' + encodeURIComponent(id); }
function goHome() {
  // aperto dal diario: "indietro" torna al diario (con la ricerca di prima)
  if (state.backToDiary && state.route.view === 'plan') { state.backToDiary = false; location.hash = '#/diario'; return; }
  state.backToDiary = false;
  if (location.hash && location.hash !== '#/') location.hash = '#/'; else route();
}

function route() {
  if (captureShareLink()) { showShareBanner(); importPendingShare(openPlan); }
  flushPending();
  const prev = state.route;
  state.route = parseRoute();
  if (state.route.view === 'plan' && prev.planId !== state.route.planId) {
    const sid = state.openSessionNext || null;   // dal diario: apre quell’attività
    state.ui = { filter: 'all', tab: 'sessions', openSession: sid, scrollToNext: !sid, scrollToSession: sid, edit: !!state.openInEdit };
    state.openInEdit = false;
    state.openSessionNext = null;
  }
  const onPlan = state.route.view === 'plan' && !!state.user;
  const onDiary = state.route.view === 'diary' && !!state.user;
  const onProfile = state.route.view === 'profile' && !!state.user;
  $('#view-home').hidden = onPlan || onDiary || onProfile;
  $('#view-plan').hidden = !onPlan;
  $('#view-diary').hidden = !onDiary;
  $('#view-profile').hidden = !onProfile;
  window.scrollTo(0, 0);
  if (onPlan) renderPlan(); else if (onDiary) renderDiary(); else if (onProfile) renderProfile(); else { document.title = 'Run Tracker'; renderHome(); }
}

/** Fuori dall'app con un link di condivisione: spiega che serve accedere per aggiungere il piano. */
function showShareBanner() {
  const b = $('#share-banner');
  if (b) b.hidden = !hasPendingShare();
}

function render() {
  if (state.route.view === 'plan' && state.user) renderPlan();
  else if (state.route.view === 'diary' && state.user) renderDiary();
  else if (state.route.view === 'profile' && state.user) renderProfile();
  else renderHome();
}

/** "Cerca aggiornamenti": scarica sw.js; se c'è una versione nuova la pagina si ricarica da sola (controllerchange). */
async function checkForUpdate() {
  const reg = window.__swReg;
  const btn = $('#btn-update');
  btn.disabled = true; btn.textContent = 'Controllo…';
  try {
    if (reg) await reg.update();
    // nessun service worker nuovo in arrivo: ricarico comunque per prendere i file freschi dalla rete
    if (!reg || (!reg.installing && !reg.waiting)) location.reload();
  } catch {
    location.reload();
  }
}

// ── avvio ───────────────────────────────────────────────────────

async function start() {
  state.store = await createStore();
  if (!state.store) return showBootError();
  state.store.onSyncError = (err) => {
    console.error(err);
    toast('Una modifica non è stata accettata dal server: ' + (err?.message || err), 'error');
  };
  watchSync(state.store);
  document.documentElement.dataset.mode = state.store.mode;
  initHome(openPlan);
  initPlan(goHome);
  initDiary({ goHome, openSession: (planId, sid) => { state.openSessionNext = sid; state.backToDiary = true; openPlan(planId); } });
  initProfile({ goHome });
  initAccountMenu();
  $('#btn-theme').onclick = toggleTheme;
  $('#app-version').textContent = APP_VERSION;
  $('#btn-update').onclick = checkForUpdate;
  $('#btn-tour').onclick = () => startTour();
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', flushPending);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushPending(); });

  state.store.finishRedirect().catch((err) => {
    if (isCancelled(err)) return;
    console.error(err);
    toast(authMessage(err), 'error');
  });

  state.store.onUser((user) => {
    state.unlistenPlans?.();
    state.unlistenPlans = null;
    state.user = user;
    state.plans = {};
    state.plansLoaded = false;
    state.plansError = '';
    renderAuth();
    showShareBanner();
    if (user) {
      state.unlistenPlans = state.store.listenPlans((plans) => {
        state.plans = plans;
        state.plansLoaded = true;
        state.plansError = '';
        render();
        resumeTimer();
        importPendingShare(openPlan);
        setTimeout(maybeStartTour, 500);
      }, (err) => {
        console.error(err);
        state.plansError = plansErrorMessage(err);
        state.plansLoaded = true;
        render();
      });
    }
    route();
    document.body.classList.remove('booting');
  });
}

start();
