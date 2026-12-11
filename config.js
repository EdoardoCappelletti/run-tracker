// Configurazione Firebase (Realtime Database + Authentication).
// Firebase Console → Impostazioni progetto (⚙) → Le tue app → Configurazione SDK web.
// Se apiKey è vuota il sito funziona lo stesso in "modalità locale": i piani restano nel browser.
// Nota: questi valori NON sono segreti (finiscono comunque nel browser); la protezione sono le regole
// del database (database.rules.json), che fanno leggere/scrivere a ogni utente solo i propri piani.
export const FIREBASE_CONFIG = {
  apiKey:            "AIzaSyC1tMmtsJHd4vHT_ia9lXOmwvUH4JJHoRc",
  authDomain:        "run-tracker-1464ef.firebaseapp.com",
  databaseURL:       "https://run-tracker-1464ef-default-rtdb.europe-west1.firebasedatabase.app",
  projectId:         "run-tracker-1464ef",
  storageBucket:     "run-tracker-1464ef.firebasestorage.app",
  messagingSenderId: "406100295415",
  appId:             "1:406100295415:web:bafc5bff894a1526809df2"
};
