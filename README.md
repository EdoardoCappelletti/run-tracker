# 🏃 Run Tracker

**Segui il tuo piano di allenamento, segna ogni attività e guarda i tuoi progressi.**
Funziona dal browser e si installa sul telefono come un'app.

👉 **https://run-tracker.web.app**

---

## ✨ Cosa fa

| | |
|---|---|
| 📋 **Piani** | Scegli un piano consigliato, creane uno a mano o importa un file `.csv` |
| ▶️ **Prossima attività** | In home trovi sempre cosa fare oggi: **Avvia** il timer guidato, segna **Fatta** o **Sposta** a un altro giorno |
| 🛡️ **Allenarsi sicuri** | Avviso se i km della settimana salgono troppo in fretta; se salti 2 o più attività propone di ripetere la settimana |
| ⏱️ **Timer guidato** | Ti accompagna fase per fase (corsa, camminata, recupero), solo a schermo |
| 📝 **Com'è andata** | Fatica 1–10, km, durata, scarpe e note per ogni attività |
| 📅 **Diario** | Riepilogo del mese, totali dell'anno, calendario e tutte le attività: cerca, filtra (anche per scarpe), ordina, esporta |
| 📈 **Andamento** | Grafici di km, passo e fatica, record personali |
| 👤 **Profilo** | Dati personali, livello, obiettivo e tempo disponibile, dal menu in alto a destra (privati, visibili solo a te) |
| 👟 **Scarpe** | Km per ogni paio e avviso quando è ora di cambiarle |
| 🔗 **Condivisione** | Manda un piano a un amico con un link (anche su WhatsApp) |
| ☁️ **Sincronizzazione** | Stessi dati su telefono e computer, funziona anche senza rete |

---

## 🚀 Come si usa

1. **Accedi** con email o con Google.
2. Tocca **Nuovo piano** e scegli un **piano consigliato** (dal primo passo alla mezza maratona).
3. Ogni giorno apri l'app e tocca **Avvia** o **Fatta** sulla prossima attività.

Al primo accesso una **guida rapida** ti mostra i pulsanti principali.

### 📱 Installala sul telefono

- **iPhone (Safari):** Condividi → *Aggiungi alla schermata Home*
- **Android (Chrome):** menu ⋮ → *Installa app*

---

## 📄 Importare un piano da file `.csv`

Basta una tabella con una riga per attività. Le colonne si riconoscono dal nome, in qualsiasi ordine.

```csv
Sett.,Giorno,Tipo,Allenamento,Fatto,Data,Fatica (1-10),Km,Minuti,Note
1,Lunedì,Corsa,8 × (1' corsa / 2' camminata),FALSE,,,,,
1,Mercoledì,Camminata,35' in salita,FALSE,,,,,
2,Lunedì,Corsa,6 × (2' corsa / 2' camminata),FALSE,,,,,
```

- Obbligatoria solo la colonna **Allenamento**.
- In cima puoi mettere dei **promemoria** (es. `Ritmo corsa,"devi riuscire a parlare"`), in fondo una tabella di **esercizi** (`Esercizio,Serie,Ripetizioni,Note`).
- Da Excel: *File → Salva con nome → CSV UTF-8*. Da Google Fogli: *File → Scarica → .csv*.

Esempi pronti: [modello vuoto](data/esempi/modello-piano.csv) · [piano completo](data/esempi/piano-corsa-mese-1.csv)

---

## 🛠️ Per sviluppatori

**Tecnologie:** HTML, CSS e JavaScript (moduli ES), **nessun build step**. Dati e accesso con **Firebase** (Realtime Database + Authentication), hosting su **Firebase Hosting**. È una PWA con service worker.

### Avvio in locale

```sh
python3 -m http.server 8000      # apri http://localhost:8000
                                 # http://localhost:8000/?locale → salva solo nel browser, senza Firebase
sh test/run.sh                   # test automatici (Chrome headless, niente Node)
```

Senza configurazione Firebase l'app parte da sola in **modalità locale**: i dati restano nel browser.

### Collegare Firebase

1. Crea un progetto su [console.firebase.google.com](https://console.firebase.google.com).
2. **Realtime Database** → crea il database.
3. **Authentication** → attiva **Email/Password** e **Google**.
4. **Impostazioni progetto → Le tue app → Web** → copia la configurazione in [`config.js`](config.js).
5. Pubblica le regole e il sito:

```sh
firebase deploy --only database   # regole (database.rules.json)
firebase deploy --only hosting    # sito
```

> I valori di `config.js` non sono segreti: la protezione sono le **regole del database**, che permettono a ogni utente di leggere e scrivere solo i propri dati.
>
> Per l'accesso con Google su iPhone il sito deve stare sullo stesso dominio indicato in `authDomain`.

### Struttura

```
index.html, app.js        pagina e avvio
config.js                 configurazione Firebase
database.rules.json       regole di sicurezza del database
sw.js, manifest.webmanifest, icons/   app installabile (PWA)
styles/                   CSS (tema chiaro e scuro)
src/
  data/     salvataggio: Firebase oppure browser
  logic/    calcoli puri: piani, statistiche, csv, timer, piani consigliati
  ui/       fogli e componenti (timer, scarpe, condivisione…)
  views/    pagine: home, piano, diario
test/       test in pagina
data/esempi/   file .csv di esempio
```

### Dati

```
plans/{utente}/{piano}/
  title, createdAt, updatedAt
  info/        promemoria del piano
  sessions/    attività: settimana, giorno, tipo, allenamento, fatta, data, fatica, km, minuti, note, scarpe
  exercises/   esercizi di rinforzo
shares/{id}    piani condivisi tramite link (solo la struttura, niente progressi)
```
