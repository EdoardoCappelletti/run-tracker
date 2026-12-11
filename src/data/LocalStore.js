// LocalStore.js — stessa interfaccia di FirebaseStore, ma i piani restano nel browser (localStorage).
// Si usa quando config.js non ha una configurazione Firebase: il sito funziona subito, senza account.
const KEY = 'run-tracker:plans:v1';

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}
function write(obj) {
  try { localStorage.setItem(KEY, JSON.stringify(obj)); } catch (e) { throw new Error('Spazio del browser pieno o non disponibile'); }
}

/** Applica {"a/b/c": v} a un oggetto annidato; null cancella (come Firebase). */
export function applyPathUpdates(target, updates) {
  for (const [path, value] of Object.entries(updates)) {
    const keys = path.split('/').filter(Boolean);
    let o = target;
    for (const k of keys.slice(0, -1)) {
      if (typeof o[k] !== 'object' || o[k] === null) o[k] = {};
      o = o[k];
    }
    const last = keys[keys.length - 1];
    if (value === null || value === undefined) delete o[last];
    else o[last] = value;
  }
  return target;
}

export class LocalStore {
  constructor() {
    this.mode = 'local';
    this.uid = 'local';
    this._subs = new Set();
    window.addEventListener('storage', (e) => { if (e.key === KEY) this._emit(); });   // altre schede
  }

  onUser(cb) {
    queueMicrotask(() => cb({ uid: 'local', name: 'Questo dispositivo', email: '', photo: '', isLocal: true }));
    return () => {};
  }
  signUpEmail() { return Promise.reject(new Error('Accesso non configurato (manca config.js)')); }
  signInEmail() { return this.signUpEmail(); }
  resetPassword() { return this.signUpEmail(); }
  signInGoogle() { return Promise.reject(new Error('Accesso Google non configurato (manca config.js)')); }
  signOut() { return Promise.resolve(); }
  finishRedirect() { return Promise.resolve(); }
  onStatus(cb) { cb({ online: true, pending: 0 }); return () => {}; }
  pendingCount() { return 0; }

  listenPlans(cb) {
    this._subs.add(cb);
    queueMicrotask(() => cb(read()));
    return () => this._subs.delete(cb);
  }
  _emit() { const all = read(); this._subs.forEach(cb => cb(all)); }

  newId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  async createPlan(record) {
    const all = read();
    const id = this.newId();
    all[id] = structuredClone(record);
    write(all); this._emit();
    return id;
  }

  async updatePlan(planId, updates) {
    const all = read();
    if (!all[planId]) throw new Error('Piano non trovato');
    applyPathUpdates(all[planId], { ...updates, updatedAt: Date.now() });
    write(all); this._emit();
  }

  /** Aggiornamenti su più piani insieme ({"id/campo": v}) senza toccare updatedAt. */
  async updatePlans(rel) {
    const all = read();
    applyPathUpdates(all, Object.fromEntries(Object.entries(rel).filter(([k]) => all[k.split('/')[0]])));
    write(all); this._emit();
  }

  async deletePlan(planId) {
    const all = read();
    delete all[planId];
    write(all); this._emit();
  }

  /** Per il passaggio a Firebase: tutti i piani locali */
  exportAll() { return read(); }

  // la condivisione richiede Firebase (il link deve funzionare su un altro telefono)
  saveShare() { return Promise.reject(new Error('La condivisione funziona solo con Firebase configurato.')); }
  getShare() { return Promise.reject(new Error('La condivisione funziona solo con Firebase configurato.')); }
  deleteShare() { return Promise.resolve(); }
}
