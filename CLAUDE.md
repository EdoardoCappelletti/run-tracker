# Run Tracker — Guida per Claude Code

## Cos'è
Tracker dei piani di allenamento (corsa + pesi). Si importa un piano in .csv (formato dell'Excel "Piano corsa – Mese 1"), si segnano sedute fatte, data, fatica 1–10, note.
**Stack**: HTML + CSS + ES6 modules (no bundler, no framework) · Firebase Realtime Database + Auth (Google + anonimo) · Firebase Hosting · PWA.
**Pubblicare**: `git push` E `firebase deploy --only hosting` (progetto `run-tracker-1464ef`, `.firebaserc`). Il sito vero è https://run-tracker.web.app — deve coincidere con `authDomain`, altrimenti il login Google su iPhone fallisce ("missing initial state"). GitHub Pages e i vecchi `run-tracker-1464ef.*` rimandano lì (script in testa a `index.html`); `firebase.json` pubblica su entrambi i siti di Hosting. Per un nuovo dominio: aggiungere `https://<dominio>/__/auth/handler` al client OAuth (Cloud Console, solo a mano) e il dominio agli autorizzati di Auth.
Login Google: popup sul computer, redirect (`signInWithRedirect`/`linkWithRedirect` + `finishRedirect` all'avvio) se aperto come app installata o se il popup è bloccato.
Struttura presa dal D&D Combat Tracker (`~/Documents/GitHub/dnd-tracker`, repo Teom99/dnd-tracker). Interfaccia e commenti in italiano.

## Architettura file

| File | Ruolo |
|---|---|
| `index.html` | Viste `#view-home` (accesso, elenco piani, import, aiuto formato) e `#view-plan` (`#plan-root`); `<dialog id="sheet">`, `#toast`, overlay del trascinamento |
| `app.js` | Entry point: sceglie l'archivio (Firebase se `config.js` ha `apiKey`, altrimenti `LocalStore`), segue l'accesso, ascolta i piani, routing a hash (`#/`, `#/piano/{id}`) |
| `config.js` | `FIREBASE_CONFIG` (vuota = modalità locale) |
| `src/utils/state.js` | Singleton `state`: `store`, `user`, `plans`, `plansLoaded`, `plansError`, `route`, `ui` (`filter`, `tab`, `openSession`, `scrollToNext`) |
| `src/utils/dom.js` | `esc` (OGNI testo da csv/database passa da qui o da `textContent`), `toast`, `download`, `debounce` (con `flush` solo se c'è un'attesa), `readTextFile` (UTF-8, ripiego windows-1252), `icon`/`hydrateIcons` |
| `src/utils/theme.js` | Tema chiaro/scuro (`data-theme`), duplicato minimo nello script inline di `index.html` |
| `src/logic/csvPlan.js` | PURO: `parseCsv`, `parsePlan` (colonne per nome via alias, info, sedute, esercizi, avvisi), `planToRecord` (mappe `iNNN`/`sNNN`/`eNNN` con `order`), `planToCsv` (rileggibile da `parsePlan`), `parseDate`/`parseFatigue`/`parseBool`, `sortedList` |
| `src/logic/planEdit.js` | PURO: creazione/modifica manuale. `emptyPlanRecord` (settimane × giorni), `duplicatePlanRecord`, `sanitizeSession/Info/Exercise`, `add/edit/delete/moveSessionUpdates` (move = scambio di `order` nella settimana), `duplicateWeekUpdates`, `deleteWeekUpdates`, `add/edit/deleteItemUpdates` (info, exercises), `typeSuggestions`, `newId` — test in `test/planEdit.html` |
| (ordine sedute) | `sessionsInOrder` (csvPlan.js) ordina per settimana e poi `order`: usarlo per "prossima seduta" ed export. `repeatWeekUpdates(plan, week)` → { updates, undo, newWeek } rinumera gli `order` |
| `src/ui/planForms.js` | Fogli `sessionForm`, `infoForm`, `exerciseForm`, `newPlanForm` (ritornano valori validati o null) e `newPlanChooser` (unico ingresso della home: Manuale / Importa .csv / Scarica modello + vista "i" sul formato con il piano di esempio). "Importa" apre il selettore file dentro il clic (`pickFile`), mai dopo un await: iPhone lo bloccherebbe |
| `src/logic/planStats.js` | (anche `FATIGUE_SCALE`/`fatigueLabel` per le etichette della fatica e `undoUpdates` per l'Annulla dopo Fatto; `toast(msg, kind, {label, run})` in `utils/dom.js` mostra il bottone) |
| ↳ | PURO: `progress`, `groupByWeek`, `nextSession` (salta le opzionali), `currentWeek`, `avgFatigue`, `fatigueSeries`, `typeTone` (colore per tipo), `toggleDoneUpdates`, `resetUpdates`, `relativeDay`, `todayIso` (data locale, non UTC) |
| (senza rete) | FirebaseStore: ogni scrittura passa da `_write` → coda `run-tracker:outbox:{uid}` in localStorage (tolta solo a conferma del server, rimandata all'avvio e alla riconnessione) + copia `run-tracker:plans-cache:{uid}` mostrata subito. `updatePlan/createPlan/deletePlan` NON aspettano il server. `onStatus` → pillola `#sync-pill`. Uscendo si cancellano copia e coda (si avvisa se ci sono modifiche non inviate). Test reale: `.smoke/offline.html` + `.smoke/logserver.py` (goOffline + ricarica) |
| `src/data/FirebaseStore.js` | Auth: email+password (`signUpEmail`, `signInEmail`, `resetPassword` con email in italiano) e Google (popup, redirect nell'app installata); l'accesso ospite è disattivato anche in Firebase. Fogli in `src/ui/authForms.js` (`authSheet`, `authMessage`) + `listenPlans`, `createPlan`, `updatePlan(planId, {"sessions/s000/done": true})`, `deletePlan` |
| `src/data/LocalStore.js` | Stessa interfaccia su `localStorage` (`run-tracker:plans:v1`); `applyPathUpdates` imita `update()` di Firebase (null cancella) |
| `src/views/home.js` | Accesso, carte dei piani, import da bottone e trascinamento |
| `src/views/importPlan.js` | File → `parsePlan` → foglio di anteprima (titolo modificabile) → `createPlan` |
| Sedute fuori piano | piano nascosto `kind: 'extra'` (titolo "Fuori piano", regola `kind` in `database.rules.json`) creato alla prima seduta; `planStats.js` `isExtraPlan`, `extraPlanId`, `extraSession`, `extraPlanRecord`, `dayName`, `EXTRA_TYPES`; escluso da home, `focusPlan`, `pinnedPlanId`, settimana record; voci diario con `extra: true`. UI `src/ui/extraSession.js` (`addExtraSession`, `editExtraSession`) |
| Fissa in cima | campo piano `pinnedAt` (numero, regola in `database.rules.json`); `planStats.js` `pinnedPlanId`, `pinUpdates` (uno solo, scrittura multipla senza toccare `updatedAt` via `store.updatePlans`); `focusPlan` preferisce il fissato; home ordina il fissato per primo |
| Guida rapida (tour) | `src/ui/tour.js`: `maybeStartTour` (una sola volta, chiave localStorage `run-tracker:tour-v1`; non parte con fogli/timer aperti o un link di condivisione in sospeso), `startTour` (link `#btn-tour` nel footer). Bersagli mancanti → fumetto al centro con esempio |
| Diario | `src/views/diary.js` (vista `#view-diary`, rotta `#/diario`); logica in `planStats.js`: `diaryEntries`, `filterDiary`, `groupDiaryByMonth`, `diaryDay`, `diaryToCsv` (`;`, BOM, cronologico), `diaryFileName`; filtri: `emptyDiaryFilter`, `applyDiaryFilter`, `diaryTypes`, `diaryPlans`, `diaryFilterChips`, `removeDiaryFilter`, `periodRange`, `FATIGUE_BANDS`, `PERIODS`, `WEEKDAYS`. Note visibili: localStorage `run-tracker:diary-notes`. Apertura seduta: `state.openSessionNext` + `state.backToDiary` (gestiti in `app.js` route/goHome), `state.ui.scrollToSession` in `renderPlan` |
| Piani consigliati | `src/logic/templates.js` (PURO: `TEMPLATES` con id, livello, settimane, sedute/sett., testi; `buildTemplate`). Gli allenamenti vanno scritti nel formato del timer (`N × (…)`, `+`, `Poi …`, note tra parentesi ignorate): `test/templates.html` verifica settimane, sedute obbligatorie per settimana, limiti e che il timer legga ogni seduta. UI nel foglio Nuovo piano (`planForms.js`, `start: 'recommended'` apre subito l'elenco), creazione in `src/ui/recommended.js` (`useTemplate`, `chooseRecommended`, usato anche dai piani completati) |
| Condivisione | `src/logic/share.js` (PURO: `shareRecord` senza progressi, `planFromShare` ripulisce dati non fidati, id 14 caratteri casuali, test in `test/share.html`); `src/ui/sharePlan.js` (foglio Condividi con WhatsApp `wa.me`, `navigator.share`, copia; arrivo: `captureShareLink` salva l'id in `run-tracker:pending-share` e pulisce l'URL, `importPendingShare` dopo login e piani caricati). DB: `shares/{id}` leggibile da tutti per id (non elencabile), scrivibile solo dal proprietario (`owner`); il piano tiene `shareId`, la copia ricevuta `sharedFrom`. Link: `https://run-tracker.web.app/#/condividi/{id}` |
| Record (in `planStats.js`) | `personalRecords(plans)` su tutti i piani (sedute fatte; corsa = `paceGroup` run; passo solo ≥1 km), `brokenRecords(before, after)` solo se un record esisteva già. Toast "Nuovo record" in `completeSession` (kind `record`, 6 s) |
| Saltata (in `planStats.js`) | campo seduta `skipped: true` (mai insieme a `done`); `isClosed(s)` = fatta o saltata: `nextSession` e la barra/«complete» delle settimane usano `isClosed`, «Sedute fatte» conta solo `done`, `progress().pct` conta entrambe. `skipUpdates`, `toggleDoneUpdates` toglie `skipped`. UI: `skipSession` in `doneFlow.js` |
| Passo (in `planStats.js`) | `paceSec(km, min)` (null fuori 1:30–30:00 /km), `formatPace`, `paceGroup` (run/walk/other dal tipo), `paceSeries`, `weeklyVolume().paces` per gruppo. Grafici in `plan.js` via `lineChart()` generico (una linea per gruppo, tooltip `{h,t,s}`) |
| `src/logic/workoutTimer.js` | PURO: `parseWorkout(testo)` → blocchi (ripetizioni `N × (…)`, fasi singole; durate SOLO con unità ' " min sec h m:ss), `warmupFromInfo(info)`, `buildPhases` (defaticamento dopo l'ultima corsa/camminata), `timerAt(phases, secondi)`, `skipSeconds`, `clock` — test in `test/workoutTimer.html` |
| `src/ui/timer.js` | Overlay a schermo intero, solo visivo: preparazione → in corso → fine. Tempo dagli orari (non dai tick), stato in `run-tracker:timer` (ripresa con `resumeTimer()` all'arrivo dei piani), Wake Lock per lo schermo, tempo saltato escluso dalla durata |
| `src/ui/doneFlow.js` | `completeSession(sid, session, write)`: segna fatta → foglio "Com'è andata?" (fatica + note, Salta, Annulla) → toast con Annulla che ripristina tutto. Usato da home (`home-done`) e piano (`done-next`) |
| (home) | `#next-up`: riquadro "Prossima seduta" con Fatta + riga settimana (`focusPlan`, `weekStrip`, `dayShort` in planStats.js) |
| `src/views/plan.js` | Vista piano (`state.ui.edit` = modalità Modifica: bottoni per sedute/settimane/promemoria/esercizi; `state.openInEdit` la attiva all'apertura di un piano appena creato): riepilogo, info, schede Sedute/Esercizi/Andamento, editor seduta, menu (rinomina, esporta, azzera, elimina). Non ridisegna mentre si scrive in una textarea/data (`pendingRender`, ridisegno al focusout); le note si salvano 0,7 s dopo l'ultimo tasto e all'uscita |
| `src/ui/dialogs.js` | `askConfirm`, `askText`, `openCustom` (in coda, Promise). Un unico `<dialog>` riusato: l'evento `close` del foglio precedente può arrivare col nuovo già aperto, perciò `onclose` conta solo se `!dlg.open` |
| `styles/base.css` | Variabili `--c-*`/`--f-*` per i due temi, colori dei tipi (`.tone-*` → `--tone`), bottoni, campi, fogli, toast |
| `styles/home.css`, `styles/plan.css` | Home/import e vista piano (grafico compreso) |
| `database.rules.json`, `firebase.json` | Regole del Realtime Database (`plans/$uid` solo al proprietario) |
| `data/esempi/` | `piano-corsa-mese-1.csv` (dall'Excel, con la tabella Pesi in fondo), `modello-piano.csv` |
| `test/csvPlan.html`, `test/planEdit.html` + `test/run.sh` | Test in pagina, eseguiti con Chrome headless (`sh test/run.sh`). `?locale` su localhost forza LocalStore per le prove nel browser |
| `manifest.webmanifest`, `sw.js`, `icons/` | PWA, service worker "prima la rete" come nel D&D Tracker. Cambiando file statici importanti, alzare `CACHE` in `sw.js` |

## Regole
- **Ogni modifica deve funzionare su browser desktop E su iPhone** (anche come app sulla Home): provare a 390px, tocchi ≥44px, niente funzioni solo al passaggio del mouse.
- **A ogni pubblicazione alzare la versione**: `APP_VERSION` in `app.js` e `CACHE` in `sw.js`. Il sw.js cambiato fa aggiornare da sola l'app installata quando torna in primo piano (`controllerchange` → ricarica, script in `index.html`); in fondo alla home c'è "Cerca aggiornamenti".
- Niente framework né build: moduli ES6 caricati dal browser, Firebase 10.12.0 da gstatic.
- Logica pura in `src/logic/` con test in `test/`; DOM solo in `src/views/` e `src/ui/`.
- Nei CSS solo variabili, mai colori letterali nei componenti.
- Scritture sempre come aggiornamenti per percorso relativo al piano (stesso formato per Firebase e LocalStore).
- Il database non ha array: liste come mappe con `order`.
- Se cambia il modello dati, aggiornare `database.rules.json`, README e questa tabella.
