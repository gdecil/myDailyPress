# MyDailyPress

MyDailyPress è un quotidiano digitale locale che raccoglie articoli da feed RSS, li traduce in italiano con Ollama e permette di salvarli in un archivio SQLite personale.

## Funzionalità

- Edizione generale e pagine per categoria: Esteri, Geopolitica, Economia, Tecnologia e Scienza.
- Fino a 30 articoli per categoria, ordinati per data e impaginati in gruppi da 10.
- Traduzione progressiva: gli articoli tradotti vengono mostrati a gruppi di 10 mentre Ollama continua con i successivi.
- Modello predefinito `qwen3:14b`; il modello resta caricato in Ollama tra le richieste.
- Ricerca per parola chiave e filtri per categoria.
- Apertura e traduzione in streaming del testo integrale, quando la fonte lo rende accessibile.
- Salvataggio degli articoli e delle traduzioni integrali in un database SQLite locale. Le traduzioni integrali archiviate si riaprono senza recuperare nuovamente la pagina originale.
- Data e ora di pubblicazione mostrate nel fuso `Europe/Rome`. Se il feed non fornisce una data valida, viene usata l’ora di acquisizione; per i vecchi articoli salvati o in cache si usa rispettivamente l’ora di salvataggio o di cache.

## Requisiti

- Node.js 22.x recente e npm. Il progetto usa `node:sqlite`, che in Node 22 può mostrare un avviso perché l’API è sperimentale.
- Ollama installato e raggiungibile dal processo Node.js.
- Un modello Ollama installato. Il valore predefinito è `qwen3:14b`.

Scarica il modello con:

```bash
ollama pull qwen3:14b
```

## Installazione e avvio

Installa le dipendenze:

```bash
npm ci
```

Per lo sviluppo:

```bash
npm run dev
```

Apri <http://localhost:3000>.

Per l’avvio in produzione:

```bash
npm run build
npm start
```

Per scegliere una porta diversa:

```bash
npm start -- --port 3001
```

## Configurazione

Le variabili opzionali si impostano in `.env.local` nella directory principale:

```dotenv
# Indirizzo dell'API Ollama raggiungibile dal server MyDailyPress
OLLAMA_HOST=http://127.0.0.1:11434

# Percorso opzionale del database SQLite
# MYDAILYPRESS_DB_PATH=./data/mydailypress.sqlite
```

Se `OLLAMA_HOST` non è impostata, l’app usa `http://127.0.0.1:11434`. Questo è normalmente l’indirizzo corretto quando Ollama gira sulla stessa macchina Windows. I valori bind `0.0.0.0` vengono automaticamente convertiti in `127.0.0.1`; in container o WSL usa l’indirizzo raggiungibile dal server.

Il modello si può cambiare dal pannello **Impostazioni** dell’app.

## Utilizzo

1. Premi **Genera edizione** per recuperare gli articoli dalle fonti RSS attive e tradurli.
2. Usa i controlli di paginazione per leggere gli articoli successivi; nelle pagine categoria puoi aggiornare i feed singolarmente.
3. Apri **Impostazioni** per cambiare modello, abilitare o disabilitare fonti RSS, aggiungere feed o modificare il nome della testata.
4. Premi **Salva** su un articolo per conservarlo in **Salvati** (`/saved`).
5. Apri un articolo per tentare di estrarne e tradurne il testo integrale. L’accesso può dipendere dalla fonte o da eventuali paywall.

## Fonti e limiti

Le fonti predefinite sono configurabili dal pannello Impostazioni:

| Categoria | Alcune fonti predefinite |
| --- | --- |
| Esteri | The Guardian, BBC News, NPR, France 24, Deutsche Welle, El País, Le Monde |
| Geopolitica | Al Jazeera English, The Diplomat, Foreign Policy, War on the Rocks, Responsible Statecraft, Geopolitical Monitor, The Interpreter, CEPA, Jamestown Foundation, Atlantic Council |
| Economia | CNBC, The Guardian Business |
| Tecnologia | Ars Technica, The Verge |
| Scienza | ScienceDaily, New Scientist |

L’app legge al massimo 20 elementi per feed, deduplica gli articoli e seleziona fino a 30 articoli per categoria. La traduzione viene inviata a Ollama in richieste sequenziali da 10 articoli. Feed non raggiungibili, contenuti duplicati o un modello che non riesce a tradurre alcuni articoli possono ridurre il totale disponibile.

## Dati e archiviazione

- **Edizione corrente, articoli salvati e traduzioni integrali:** SQLite, per impostazione predefinita in `data/mydailypress.sqlite`. L’edizione corrente è condivisa da tutti gli accessi e resta disponibile fino alla generazione successiva. Aggiornare una categoria sostituisce solo gli articoli di quella categoria; generare dalla home sostituisce l’intera edizione. La cartella viene creata automaticamente. Imposta `MYDAILYPRESS_DB_PATH` per usare un altro percorso.
- **Feed, preferenze e cache di supporto alle traduzioni:** `localStorage` del browser. La cache di supporto scade dopo 12 ore ed è specifica per browser; non determina l’edizione mostrata.
- **Modifiche agli articoli salvati:** le richieste con host locale (`localhost`, loopback o `192.168.x.x`) sono consentite senza password. Gli altri host richiedono `ADMIN_PASSWORD`, impostata nell’ambiente del server o in `.env.local` (ignorato da Git). Il modulo nell’intestazione conserva la password in `sessionStorage` per la scheda corrente e la invia nell’header `x-admin-password`. Le letture restano pubbliche. Questa protezione è intenzionalmente semplice: senza HTTPS la password viaggia in chiaro; usa HTTPS per gli accessi remoti.
- Il controllo locale usa il nome host della richiesta perché l’inoltro TCP Windows→WSL non conserva l’IP originale del client. Non è un confine di sicurezza forte: un client remoto può falsificare l’header `Host`. Non usarlo per proteggere dati o operazioni critiche.
- Per conservare i salvati, includi il file SQLite nei backup. Non cancellare `data/mydailypress.sqlite` se vuoi mantenere l’archivio.
- In WSL, il servizio systemd `mydailypress.service` avvia la versione di produzione sulla porta 3001 e la riavvia in caso di errore. Controlla lo stato con `systemctl status mydailypress` e i log con `journalctl -u mydailypress`.

## API interne

- `GET /api/edition` — legge l’edizione condivisa corrente.
- `PUT /api/edition` — sostituisce atomicamente l’edizione condivisa.
- `GET /api/models` — elenca i modelli disponibili nell’istanza Ollama configurata.
- `POST /api/feeds` — recupera articoli dai feed RSS forniti.
- `POST /api/generate-edition` — traduce un gruppo di massimo 10 articoli.
- `POST /api/translate-full` — estrae e traduce il testo integrale, restituendo eventi in streaming NDJSON.
- `GET /api/saved-articles` — elenca gli articoli salvati.
- `GET /api/saved-articles?translationFor=<id>` — recupera la traduzione integrale archiviata per un articolo.
- `POST /api/saved-articles` — salva un articolo e, se presente nel body, la sua traduzione integrale; per gli host non locali richiede `x-admin-password`.
- `DELETE /api/saved-articles?id=…` — rimuove un articolo salvato; per gli host non locali richiede `x-admin-password`.

## Risoluzione dei problemi

- **Ollama non è raggiungibile:** verifica che sia in esecuzione, controlla `OLLAMA_HOST` e prova `ollama list`.
- **Errore durante l’inizializzazione GPU:** verifica la memoria disponibile e i driver; prova un modello più piccolo o una quantizzazione diversa.
- **Vedi pochi articoli:** aggiorna la categoria e controlla in Impostazioni che i feed siano attivi. La paginazione compare solo quando sono disponibili più di 10 articoli.
- **Il testo integrale non è disponibile:** la fonte potrebbe limitare l’estrazione o richiedere un abbonamento.
