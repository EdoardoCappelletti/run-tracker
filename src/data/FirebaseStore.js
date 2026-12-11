// FirebaseStore.js — accesso e piani su Firebase (Realtime Database + Auth).
// Modello dati: plans/{uid}/{planId}/ { title, createdAt, updatedAt, source, info/, sessions/, exercises/ }
// Ogni utente vede e scrive solo plans/{proprio uid} (vedi database.rules.json).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {
  getDatabase, ref, onValue, update, remove, push, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import {
  getAuth, onAuthStateChanged, signInAnonymously, signInWithPopup, linkWithPopup,
  signInWithRedirect, linkWithRedirect, getRedirectResult,
  signInWithCredential, GoogleAuthProvider, signOut,
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';

export class FirebaseStore {
  constructor(config) {
    this.mode = 'firebase';
    this._app = initializeApp(config);
    this._db = getDatabase(this._app);
    this._auth = getAuth(this._app);
    this._provider = new GoogleAuthProvider();
    this._provider.setCustomParameters({ prompt: 'select_account' });
    this.uid = null;
  }

  /** cb(user|null) a ogni cambio di accesso. user = { uid, name, email, photo, isGuest } */
  onUser(cb) {
    return onAuthStateChanged(this._auth, (u) => {
      this.uid = u?.uid ?? null;
      cb(u ? {
        uid: u.uid,
        name: u.displayName || (u.isAnonymous ? 'Ospite' : u.email || 'Utente'),
        email: u.email || '',
        photo: u.photoURL || '',
        isGuest: u.isAnonymous,
      } : null);
    });
  }

  signInGuest() { return signInAnonymously(this._auth); }

  /**
   * Da ospite collega l'account Google (stesso uid, i piani restano); altrimenti accesso normale.
   * Popup sul computer; redirect quando il sito è aperto come app installata (iPhone: i popup lì non tornano
   * indietro) o se il popup viene bloccato. Il redirect funziona solo perché il sito è servito dallo stesso
   * dominio di authDomain (Firebase Hosting, vedi index.html): da github.io Safari perderebbe lo stato.
   */
  async signInGoogle() {
    const current = this._auth.currentUser;
    const guest = !!current?.isAnonymous;
    if (useRedirect()) {
      return guest ? linkWithRedirect(current, this._provider) : signInWithRedirect(this._auth, this._provider);
    }
    try {
      return guest ? await linkWithPopup(current, this._provider) : await signInWithPopup(this._auth, this._provider);
    } catch (err) {
      if (err?.code === 'auth/popup-blocked') {
        return guest ? linkWithRedirect(current, this._provider) : signInWithRedirect(this._auth, this._provider);
      }
      return this._recover(err);
    }
  }

  /** Esito di un accesso con redirect (da chiamare all'avvio). */
  async finishRedirect() {
    try { await getRedirectResult(this._auth); }
    catch (err) { await this._recover(err); }
  }

  /** L'account Google era già usato altrove: si entra con quello (i piani dell'ospite restano sull'ospite). */
  _recover(err) {
    if (err?.code === 'auth/credential-already-in-use') {
      const cred = GoogleAuthProvider.credentialFromError(err);
      if (cred) return signInWithCredential(this._auth, cred);
    }
    throw err;
  }

  signOut() { return signOut(this._auth); }

  /** cb({planId: plan}) a ogni modifica dei piani dell'utente; ritorna la funzione per smettere di ascoltare. */
  listenPlans(cb, onError) {
    if (!this.uid) throw new Error('Non hai fatto l\'accesso');
    return onValue(ref(this._db, `plans/${this.uid}`), (snap) => cb(snap.val() || {}), onError);
  }

  newId() { return push(ref(this._db, `plans/${this.uid}`)).key; }

  async createPlan(record) {
    const id = this.newId();
    await update(ref(this._db, `plans/${this.uid}/${id}`), { ...record, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return id;
  }

  /** updates: { "sessions/s001/done": true, "title": "..." } relativi al piano */
  updatePlan(planId, updates) {
    const u = { ...updates, updatedAt: serverTimestamp() };
    return update(ref(this._db, `plans/${this.uid}/${planId}`), u);
  }

  deletePlan(planId) { return remove(ref(this._db, `plans/${this.uid}/${planId}`)); }
}

function useRedirect() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

export function isPermissionError(err) {
  return /permission[_ ]denied/i.test(String(err?.code || err?.message || ''));
}
