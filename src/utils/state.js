// state.js — stato globale (singleton), come nel D&D Tracker.
export const state = {
  store: null,        // FirebaseStore | LocalStore
  user: null,         // { uid, name, email, photo, isGuest, isLocal? }
  plans: {},          // { planId: plan } dell'utente, aggiornati in tempo reale
  plansLoaded: false,
  unlistenPlans: null,
  route: { view: 'home', planId: null },
  ui: {
    filter: 'all',    // all | todo | done (vista piano)
    tab: 'sessions',  // sessions | exercises | trend
    openSession: null // id della seduta aperta (dettagli)
  },
};
