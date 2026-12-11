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

// Versione del sito: alzarla a OGNI pubblicazione insieme a CACHE in sw.js (sw.js cambiato = aggiornamento automatico)
export const APP_VERSION = '2026.12.11-11';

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
    console.error('Firebase non disponibile, uso il salvataggio locale', err);
    toast('Firebase non raggiungibile: i dati restano in questo browser', 'error');
    return new LocalStore();
  }
}

// ── routing ─────────────────────────────────────────────────────

function parseRoute() {
  const m = location.hash.match(/^#\/piano\/([^/?#]+)/);
  return m ? { view: 'plan', planId: decodeURIComponent(m[1]) } : { view: 'home', planId: null };
}

function openPlan(id) { location.hash = '#/piano/' + encodeURIComponent(id); }
function goHome() { if (location.hash && location.hash !== '#/') location.hash = '#/'; else route(); }

function route() {
  flushPending();
  const prev = state.route;
  state.route = parseRoute();
  if (state.route.view === 'plan' && prev.planId !== state.route.planId) {
    state.ui = { filter: 'all', tab: 'sessions', openSession: null, scrollToNext: true, edit: !!state.openInEdit };
    state.openInEdit = false;
  }
  const onPlan = state.route.view === 'plan' && !!state.user;
  $('#view-home').hidden = onPlan;
  $('#view-plan').hidden = !onPlan;
  if (onPlan) renderPlan(); else { document.title = 'Run Tracker'; renderHome(); }
  window.scrollTo(0, 0);
}

function render() {
  if (state.route.view === 'plan' && state.user) renderPlan(); else renderHome();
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
  document.documentElement.dataset.mode = state.store.mode;
  initHome(openPlan);
  initPlan(goHome);
  $('#btn-theme').onclick = toggleTheme;
  $('#app-version').textContent = APP_VERSION;
  $('#btn-update').onclick = checkForUpdate;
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
    if (user) {
      state.unlistenPlans = state.store.listenPlans((plans) => {
        state.plans = plans;
        state.plansLoaded = true;
        state.plansError = '';
        render();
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
