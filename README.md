# 🏃 Run Tracker

Tracker dei piani di allenamento: importi un piano in **.csv** (lo stesso formato dell'Excel "Piano corsa"), lo vedi diviso per settimane e segni ogni seduta come fatta, con data, fatica percepita (1–10) e note. I progressi si sincronizzano in tempo reale tra telefono e computer.

Sito: **https://run-tracker.web.app**

Stessa struttura del [D&D Combat Tracker](https://github.com/Teom99/dnd-tracker): HTML + CSS + moduli ES6, **nessun build step**, Firebase Realtime Database + Auth, installabile come app (PWA). Codice su GitHub, sito su Firebase Hosting.

## Caratteristiche

- **Un solo bottone "Nuovo piano"** con tre scelte: **Manuale** (nome, settimane, giorni di allenamento), **Importa .csv**, **Scarica modello .csv**; il tasto **i** spiega il formato e offre il piano di esempio. Si può anche trascinare un .csv sulla pagina
- **Piano manuale** e **modificalo** quando vuoi: aggiungi/modifica/sposta/elimina sedute, duplica o elimina settimane, promemoria ed esercizi (bottone ✎ nel piano)
- **Prossima seduta in home** (sezione separata sopra "I miei piani"), con **Fatta** a un tocco (e Annulla) e la riga della settimana (●●○○ 2/4); mostra il piano usato più di recente
- **"Com'è andata?"** dopo Fatta (home e prossima seduta del piano): fatica 1–10 con etichette e note; "Salta" per lasciare solo la spunta. Le spunte nella lista restano rapide, senza popup. Nei dettagli di una seduta (data, fatica, note) c'è il bottone **Fatta** che salva, chiude i dettagli e torna all'elenco
- **Ripeti settimana**: il bottone "Ripeti" accanto a ogni settimana la copia subito dopo (senza progressi) e sposta avanti le successive, con Annulla
- **Funziona senza rete**: le modifiche vanno in una coda salvata sul telefono e partono appena torna la connessione, anche se nel frattempo chiudi l'app; la sincronizzazione avviene in silenzio: in alto compare solo "Offline · N da sincronizzare" (o "Sincronizzo…" se resta bloccata oltre 8 s). L'app si apre anche senza campo con l'ultima copia dei piani (serve la rete solo al primissimo avvio)
- **Km e durata** facoltativi per seduta (in "Com'è andata?" e nei dettagli; durata come 40 o 1:05), mostrati nella seduta e in Andamento con i totali per settimana; colonne `Km` e `Minuti` nel .csv
- **Scarpe e chilometri** (home → "Le mie scarpe" o "Gestisci"): nome, km già fatti, limite (di solito 700 km); quando segni una seduta (Fatta, fuori piano, editor nel piano) scegli le scarpe, proposte da sole per corse e camminate. Riquadro in home con barra per ogni paio, "Quasi da cambiare" dall'85% e "Superato il limite"; avviso 👟 quando una seduta passa la soglia. Si possono ritirare (i km restano nel diario) o eliminare. Le scarpe compaiono nel diario e nella colonna "Scarpe" del .csv
- **Obiettivo della settimana** (home → "Obiettivo della settimana"): km, uscite o minuti da lunedì a domenica, contando tutte le sedute fatte (anche fuori piano). Riquadro "Questa settimana" con barra, quanto manca, giorni allenati; avviso "🎯 Obiettivo raggiunto" quando lo superi. Suggerimento dalla media delle ultime 4 settimane; "Togli obiettivo" per toglierlo
- **Sedute fuori piano** (home → "Aggiungi una seduta fuori piano", oppure "Aggiungi" nel Diario): una corsa non prevista (con un amico, una gara, bici…) con data, tipo, fatica, km, durata e note. Conta nel diario (etichetta "Fuori piano"), nei totali dell'anno e nei record, ma non è un piano e non cambia la Prossima seduta. Dal diario si modifica o si elimina. Gare, ripetute e trail contano come corsa per passo e record
- **Fissa in cima** (menu ⋯ del piano): il piano fissato resta primo in "I miei piani" (con 📌) e la Prossima seduta in home viene sempre da lì. Uno solo alla volta; "Non fissare più" lo sgancia
- **Guida rapida**: al primo accesso un tour di 4 passi illumina i pulsanti principali (Nuovo piano, Avvia/Fatta della prossima seduta, riquadro dell'anno con il Diario, come installarla sulla Home). Si salta in ogni momento e si rivede da "Guida rapida" in fondo alla home
- **Diario** (home → "Diario" nel riquadro dell'anno, indirizzo `#/diario`): in cima il **calendario del mese** (giorni allenati colorati per tipo, frecce per cambiare mese, totali del mese; tocca un giorno per vedere solo quello nell'elenco); sotto tutte le sedute fatte di tutti i piani, dalla più recente, divise per mese, con km, tempo, passo, fatica e note. Ricerca (es. "ginocchio", senza badare ad accenti); **Filtra** per tipo di seduta, piano, data dell'attività (ultimi 30 giorni, 3 mesi, quest'anno o date a scelta), giorno della settimana, fatica, km e "solo con note", con i filtri attivi come etichette rimovibili; **Ordina** per più recenti, più vecchie, più km, più lunghe, passo più veloce, più faticose o più facili (fuori dall'ordine per data diventa una lista unica con la data completa e il valore in evidenza); **Note** mostra o nasconde le note (vista compatta, la scelta resta salvata); toccando una voce si apre quella seduta nel suo piano, e "indietro" torna al diario. **Esporta** scarica un .csv (data, giorno, piano, settimana, tipo, allenamento, km, durata, passo, fatica, note) con le sedute mostrate (ricerca e filtri compresi), dalla più vecchia; separatore `;` e virgola decimale, si apre direttamente in Excel in italiano
- **Totali dell'anno** in home, sotto la Prossima seduta: "Nel 2026: 64 sedute · 312 km · 38 h di allenamento" su tutti i piani (sedute fatte con data nell'anno; km e tempo solo se scritti)
- **Piani completati a parte**: in home "I miei piani" mostra solo quelli in corso; i piani finiti (tutte le sedute fatte o saltate) vanno nella sezione "Completati", chiusa di default
- **Piani consigliati** (Nuovo piano → Piani consigliati, oppure "scegli un piano consigliato" quando un piano è completato): 10 piani pronti per livello — Principiante: *Primi passi: cammina e corri* (4 sett.), *Camminata veloce in forma* (6), *Da 0 a 5 km* (8), *Mantenimento facile* (4); Intermedio: *5 km più veloce* (6), *Verso i 10 km* (10), *Mantenimento: 3 corse a settimana* (4), *Corsa + rinforzo* (6); Avanzato: *Mezza maratona* (12), *Mantenimento avanzato* (4). I mantenimenti si ripetono con "Crea il successivo". Scheda con per chi è, durata e settimane; "Usa questo piano" crea una copia tutta da fare, con promemoria ed esercizi di rinforzo, leggibile dal timer guidato
- **Condividi un piano** (menu ⋯ del piano → Condividi): crea un link da mandare su WhatsApp, con le altre app del telefono o da copiare. Chi lo apre (dopo essersi registrato o aver fatto l'accesso) vede un'anteprima e aggiunge una copia tutta da fare. Nel link c'è solo la struttura del piano (settimane, sedute, promemoria, esercizi): progressi, fatica, km, tempi e note restano privati. Il link resta lo stesso e si aggiorna riaprendo Condividi; "Smetti di condividere" lo disattiva
- **Record personali** (su tutti i piani) in Andamento: corsa più lunga, passo migliore di corsa (almeno 1 km), seduta più lunga, settimana con più km. Quando li batti segnando una seduta fatta compare "🏆 Nuovo record"
- **Riepilogo della settimana** nella Prossima seduta in home: sotto la riga dei giorni, "2 di 4 sedute fatte · 8,5 km · 55 min · 1 saltata" (km e minuti solo se scritti)
- **Salta seduta**: "Salta questa seduta" (home, piano) o "Salta" nei dettagli la segna come saltata (grigia, diversa da fatta) e il piano va avanti; con Annulla, "Non saltare" per ripristinarla, o spuntala se poi la fai. Nel .csv la colonna Fatto vale `SALTATA`
- **Passo medio** (min/km) calcolato da solo quando una seduta ha km e durata: nella seduta, nel popup "Com'è andata?" mentre scrivi, e in Andamento (media di corsa e camminata separate) con il grafico **Passo nel tempo** (una linea per la corsa e una per la camminata)
- **Timer guidato** (solo a schermo, niente suoni): "Avvia" sulla prossima seduta o "Timer" nei dettagli legge l'allenamento (es. `8 × (1' corsa / 2' camminata)`), aggiunge riscaldamento/defaticamento se i promemoria li indicano, e mostra fase colorata, conto alla rovescia, ripetizione, prossima fase e avanzamento; Pausa/Salta/Termina; schermo sempre acceso; riprende se l'app si chiude; alla fine "Segna come fatta" con la durata già compilata
- **Annulla** subito dopo aver segnato una seduta come fatta (o da fare): compare per qualche secondo in basso
- **Fatica con etichette** (1 Molto facile … 10 Al limite) e il "test della parola" per votare sempre allo stesso modo
- **Crea il successivo** a piano completato (home e piano): copia senza progressi con il nome che continua la serie (Mese 1 → Mese 2), aperta in modifica
- **Duplica piano** (es. dal Mese 1 al Mese 2) con i progressi azzerati
- **Import .csv** con anteprima (nome modificabile, settimane, sedute, tipi, avvisi sulle righe strane); trascina il file sulla pagina o usa "Importa .csv"
- **Piano di esempio** già pronto (Piano corsa – Mese 1, con la tabella dei pesi) e **modello .csv** scaricabile
- **Vista per settimane**: settimana in corso evidenziata, prossima seduta in cima con il bottone "Fatta", filtri Tutte / Da fare / Fatte
- **Ogni seduta**: fatto (spuntando, la data diventa oggi), data, fatica 1–10, note con salvataggio automatico
- **Promemoria del piano** (le righe in cima al .csv, es. "Ritmo corsa", "Ogni corsa")
- **Esercizi** (tabella facoltativa in fondo al .csv: esercizio, serie, ripetizioni, note)
- **Andamento**: sedute fatte per settimana e grafico della fatica, con tabella
- **Esporta .csv** con i progressi (si riapre in Excel/Numbers e si reimporta), rinomina, azzera progressi, elimina
- **Accesso** con **Registrati / Accedi** (email e password, con "Password dimenticata?" via email) oppure **Accedi con Google**
- **Modalità locale**: senza configurazione Firebase il sito funziona lo stesso, salvando nel browser
- Tema chiaro/scuro, pensato prima per il telefono

## Formato del .csv

```
Ritmo corsa,"8-8,5 km/h, pendenza 1%: devi riuscire a parlare"      ← info (facoltative)
Ogni corsa,"5' di camminata prima; 5' di camminata + stretching dopo"
                                                                     ← riga vuota
Sett.,Giorno,Tipo,Allenamento,Fatto,Data,Fatica (1-10),Km,Minuti,Note          ← intestazione
1,Lunedì,Corsa + pesi,8 × (1' corsa / 2' camminata). Poi pesi 25',FALSE,,,
1,Mercoledì,Camminata in salita,"35' al 10-12%, 4,5 km/h",FALSE,,,
...
                                                                     ← riga vuota (facoltativa)
Esercizio,Serie,Ripetizioni,Note                                     ← esercizi (facoltativi)
Squat o pressa,3,8-10,"Carico moderato, tecnica pulita"
```

- Le colonne si riconoscono **dal nome**, in qualunque ordine. Obbligatoria solo `Allenamento`.
- Separatore virgola, punto e virgola o tab (rilevato da solo). UTF-8 (anche con BOM); i file di Excel per Windows in windows-1252 vengono letti lo stesso.
- `Fatto`: TRUE/FALSE, VERO/FALSO, sì, x, ✓ · `Data`: gg/mm/aaaa o aaaa-mm-gg · `Fatica`: 1–10 (anche 7,5)
- `Sett.` vuota = stessa settimana della riga sopra. La riga "Sedute fatte" dell'Excel è calcolata e viene ignorata.
- Da Excel: *File → Salva con nome → CSV UTF-8*. Da Google Fogli: *File → Scarica → .csv*.

Esempi: [`data/esempi/piano-corsa-mese-1.csv`](data/esempi/piano-corsa-mese-1.csv), [`data/esempi/modello-piano.csv`](data/esempi/modello-piano.csv).

## Configurare il database (Firebase)

Senza questi passi il sito parte in **modalità locale** (i piani restano nel browser). Per la sincronizzazione:

1. [console.firebase.google.com](https://console.firebase.google.com) → **Aggiungi progetto** (Analytics non serve).
2. **Build → Realtime Database → Crea database** (posizione `europe-west1`, avvio in *modalità bloccata*).
3. **Realtime Database → Regole**: incolla il contenuto di [`database.rules.json`](database.rules.json) → Pubblica.
4. **Build → Authentication → Inizia** → *Sign-in method*: attiva **Google** e **Anonimo**.
5. **Authentication → Impostazioni → Domini autorizzati**: aggiungi `<utente>.github.io`.
6. **Impostazioni progetto (⚙) → Le tue app → Web (`</>`)**: registra l'app e copia la configurazione in [`config.js`](config.js).

In alternativa, le regole si pubblicano con la CLI: `firebase deploy --only database` (usa `firebase.json`).

I valori di `config.js` non sono segreti (finiscono comunque nel browser): la protezione sono le regole, che fanno leggere e scrivere a ogni utente **solo i propri piani**.

### Modello dati

```
plans/{uid}/{planId}/
  title, createdAt, updatedAt, source (nome del file importato)
  info/{iNNN}/       order, label, value
  sessions/{sNNN}/   order, week, day, type, workout, done, date (aaaa-mm-gg), fatigue (1–10), notes
  exercises/{eNNN}/  order, name, sets, reps, notes
```

## Sviluppo

```sh
python3 -m http.server 8000     # poi apri http://localhost:8000
sh test/run.sh                  # test in pagina con Chrome headless (niente Node)
# http://localhost:8000/?locale  → salvataggio nel browser invece di Firebase (solo su localhost)
```

## Pubblicazione

Indirizzo del sito: **https://run-tracker.web.app** (Firebase Hosting).

```sh
firebase deploy --only hosting      # pubblica il sito
firebase deploy --only database     # pubblica le regole del database
```

Il sito deve stare sullo **stesso dominio di `authDomain`** (`config.js`): se no, su iPhone il login Google fallisce con
"missing initial state" (Safari separa i dati tra domini). Per questo GitHub Pages (`edoardocappelletti.github.io/run-tracker`)
resta attivo ma rimanda subito all'indirizzo di Firebase (script in testa a `index.html`), tenendo la pagina aperta.
Anche i vecchi indirizzi `run-tracker-1464ef.web.app`/`.firebaseapp.com` (sito predefinito del progetto, pubblicato con lo stesso contenuto) rimandano lì. Il redirect URI `https://run-tracker.web.app/__/auth/handler` è stato aggiunto a mano al client OAuth in Google Cloud Console.
