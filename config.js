// Configurazione Firebase (Realtime Database + Authentication).
// Firebase Console → Impostazioni progetto (⚙) → Le tue app → Configurazione SDK web.
// Se apiKey è vuota il sito funziona lo stesso in "modalità locale": i piani restano nel browser.
// Nota: questi valori NON sono segreti (finiscono comunque nel browser); la protezione sono le regole
// del database (database.rules.json), che fanno leggere/scrivere a ogni utente solo i propri piani.
export const FIREBASE_CONFIG = {
  apiKey:            "",
  authDomain:        "",
  databaseURL:       "",
  projectId:         "",
  storageBucket:     "",
  messagingSenderId: "",
  appId:             ""
};
