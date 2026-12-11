// FirebaseStore.js — accesso e piani su Firebase (Realtime Database + Auth).
// Modello dati: plans/{uid}/{planId}/ { title, createdAt, updatedAt, source, info/, sessions/, exercises/ }
// Ogni utente vede e scrive solo plans/{proprio uid} (vedi database.rules.json).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {
  getDatabase, ref, onValue, update, push, serverTimestamp, get, set, remove,
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { applyPathUpdates } from './LocalStore.js';

// ── senza rete ──────────────────────────────────────────────────
// Firebase sul web tiene le scritture non ancora inviate solo in memoria: chiudendo l'app senza rete si
// perderebbero. Ogni scrittura passa quindi da una coda salvata nel telefono (localStorage, per utente)
// e viene tolta solo quando il server conferma; all'avvio la coda si rimanda. Una copia dei piani
// permette di aprire l'app e lavorare anche senza campo.
const TS = '__ts__';   // segnaposto per serverTimestamp() dentro la coda (che deve essere JSON)
const OUTBOX = (uid) => `run-tracker:outbox:${uid}`;
const SNAPSHOT = (uid) => `run-tracker:plans-cache:${uid}`;
const loadJson = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const saveJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* spazio pieno: resta in memoria */ } };
const mapTs = (v, ts) => (v === TS ? ts() : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapTs(x, ts)])) : v);
import {
  getAuth, onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider, signOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail,
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';

export class FirebaseStore {
  constructor(config) {
    this.mode = 'firebase';
    this._app = initializeApp(config);
    this._db = getDatabase(this._app);
    this._auth = getAuth(this._app);
    this._auth.languageCode = 'it';   // email di reset e pagine di Firebase in italiano
    this._provider = new GoogleAuthProvider();
    this._provider.setCustomParameters({ prompt: 'select_account' });
    this.uid = null;
    this._plans = null;          // ultima copia nota dei piani dell'utente
    this._subs = new Set();
    this._outbox = [];
    this._sending = new Set();   // id delle scritture già mandate in questa sessione
    this._online = true;
    this._statusSubs = new Set();
    this.onSyncError = (err) => console.error(err);
    // stato della connessione al database (con un attimo di tolleranza all'avvio)
    let t = null;
    onValue(ref(this._db, '.info/connected'), (snap) => {
      clearTimeout(t);
      if (snap.val() === true) { this._setOnline(true); this._flush(); }
      else t = setTimeout(() => this._setOnline(false), 2500);
    });
    window.addEventListener('offline', () => this._setOnline(false));
  }

  // ── stato sincronizzazione: cb({ online, pending }) ──
  onStatus(cb) { this._statusSubs.add(cb); cb(this.status()); return () => this._statusSubs.delete(cb); }
  status() { return { online: this._online, pending: this._outbox.length }; }
  pendingCount() { return this._outbox.length; }
  _setOnline(v) { if (this._online !== v) { this._online = v; this._emitStatus(); } }
  _emitStatus() { const st = this.status(); this._statusSubs.forEach(cb => cb(st)); }

  /** Scrittura relativa a plans/{uid}: in coda, applicata subito alla copia locale, poi inviata. */
  _write(rel) {
    if (!this.uid) return Promise.reject(new Error('Non hai fatto l\'accesso'));
    const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), u: rel };
    this._outbox.push(item);
    saveJson(OUTBOX(this.uid), this._outbox);
    if (this._plans) { applyPathUpdates(this._plans, mapTs(rel, () => Date.now())); this._emitPlans(); }
    this._emitStatus();
    this._send(item);
    return Promise.resolve();   // non si aspetta il server: senza rete l'app deve andare avanti
  }

  _send(item) {
    if (this._sending.has(item.id)) return;
    this._sending.add(item.id);
    const uid = this.uid;
    update(ref(this._db, `plans/${uid}`), mapTs(item.u, () => serverTimestamp()))
      .then(() => this._done(uid, item.id))
      .catch((err) => {
        // rifiutata dal server (es. regole): inutile riprovare, si toglie e si avvisa
        this._done(uid, item.id);
        this.onSyncError(err);
      });
  }

  _done(uid, id) {
    if (uid !== this.uid) return;
    this._outbox = this._outbox.filter(x => x.id !== id);
    saveJson(OUTBOX(uid), this._outbox);
    this._emitStatus();
  }

  _flush() { this._outbox.forEach(item => this._send(item)); }

  _emitPlans() { const v = this._plans || {}; this._subs.forEach(cb => cb(v)); }

  /** cb(user|null) a ogni cambio di accesso. user = { uid, name, email, photo } */
  onUser(cb) {
    return onAuthStateChanged(this._auth, (u) => {
      this.uid = u?.uid ?? null;
      this._plans = null;
      this._sending.clear();
      this._outbox = this.uid ? loadJson(OUTBOX(this.uid), []) : [];
      this._emitStatus();
      cb(u ? {
        uid: u.uid,
        name: u.displayName || u.email || 'Utente',
        email: u.email || '',
        photo: u.photoURL || '',
      } : null);
    });
  }

  /** Registrazione con email vera + password (l'email serve per "Password dimenticata?"). */
  signUpEmail(email, password) { return createUserWithEmailAndPassword(this._auth, email.trim(), password); }

  signInEmail(email, password) { return signInWithEmailAndPassword(this._auth, email.trim(), password); }

  /** Email (in italiano) con il link per scegliere una nuova password; poi "Continua" riporta al sito. */
  resetPassword(email) {
    return sendPasswordResetEmail(this._auth, email.trim(), { url: location.origin + '/' });
  }

  /**
   * Accesso con Google. Popup sul computer; redirect quando il sito è aperto come app installata (iPhone: i popup lì non tornano
   * indietro) o se il popup viene bloccato. Il redirect funziona solo perché il sito è servito dallo stesso
   * dominio di authDomain (Firebase Hosting, vedi index.html): da github.io Safari perderebbe lo stato.
   */
  async signInGoogle() {
    if (useRedirect()) return signInWithRedirect(this._auth, this._provider);
    try {
      return await signInWithPopup(this._auth, this._provider);
    } catch (err) {
      if (err?.code === 'auth/popup-blocked') return signInWithRedirect(this._auth, this._provider);
      throw err;
    }
  }

  /** Esito di un accesso con redirect (da chiamare all'avvio); l'errore va mostrato a chi chiama. */
  finishRedirect() { return getRedirectResult(this._auth); }

  /** Esce e toglie dal telefono la copia dei piani (e le modifiche non inviate: chi chiama avvisa prima). */
  async signOut() {
    const uid = this.uid;
    await signOut(this._auth);
    if (uid) { localStorage.removeItem(SNAPSHOT(uid)); localStorage.removeItem(OUTBOX(uid)); }
  }

  /** cb({planId: plan}) a ogni modifica dei piani dell'utente; ritorna la funzione per smettere di ascoltare. */
  listenPlans(cb, onError) {
    if (!this.uid) throw new Error('Non hai fatto l\'accesso');
    const uid = this.uid;
    this._subs.add(cb);
    // subito la copia salvata (+ modifiche in coda), poi il server quando risponde
    const cached = loadJson(SNAPSHOT(uid), null);
    if (cached && !this._plans) {
      this._plans = cached;
      for (const it of this._outbox) applyPathUpdates(this._plans, mapTs(it.u, () => Date.now()));
      queueMicrotask(() => this._subs.has(cb) && cb(this._plans));
    }
    this._flush();   // rimanda ciò che era rimasto in coda (anche da una sessione precedente)
    const off = onValue(ref(this._db, `plans/${uid}`), (snap) => {
      if (uid !== this.uid) return;
      this._plans = snap.val() || {};   // include già le scritture in attesa (Firebase le sovrappone)
      saveJson(SNAPSHOT(uid), this._plans);
      this._emitPlans();
    }, onError);
    return () => { off(); this._subs.delete(cb); };
  }

  newId() { return push(ref(this._db, `plans/${this.uid}`)).key; }   // generato sul telefono: va anche offline

  async createPlan(record) {
    const id = this.newId();
    await this._write({ [id]: { ...record, createdAt: TS, updatedAt: TS } });
    return id;
  }

  /** updates: { "sessions/s001/done": true, "title": "..." } relativi al piano */
  updatePlan(planId, updates) {
    const rel = {};
    for (const [k, v] of Object.entries(updates)) rel[`${planId}/${k}`] = v;
    rel[`${planId}/updatedAt`] = TS;
    return this._write(rel);
  }

  deletePlan(planId) { return this._write({ [planId]: null }); }

  /** Aggiornamenti su più piani insieme ({"id/campo": v}) senza toccare updatedAt (es. fissa in cima). */
  updatePlans(rel) { return this._write(rel); }

  // ── condivisione: shares/{id} si legge con il link (anche senza account), lo scrive solo chi l'ha creato ──
  // Serve la rete: un link creato offline non funzionerebbe per l'amico.
  async saveShare(id, data) {
    if (!this.uid) throw new Error('Accedi per condividere.');
    await online(set(ref(this._db, `shares/${id}`), { ...data, owner: this.uid, updatedAt: serverTimestamp() }));
    return id;
  }

  async getShare(id) {
    const snap = await online(get(ref(this._db, `shares/${id}`)));
    return snap.exists() ? snap.val() : null;
  }

  deleteShare(id) { return online(remove(ref(this._db, `shares/${id}`))); }
}

/** Promessa che richiede la rete: dopo 12 s senza risposta → errore chiaro. */
function online(p, ms = 12000) {
  let t;
  const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(new Error('Serve la connessione: riprova quando sei online.')), ms); });
  return Promise.race([p, timeout]).finally(() => clearTimeout(t));
}

function useRedirect() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

export function isPermissionError(err) {
  return /permission[_ ]denied/i.test(String(err?.code || err?.message || ''));
}
