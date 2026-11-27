# xXx Latin Radio Bot

Bot Telegram in Node.js per monitorare e gestire AzuraCast. Pensato per essere eseguito in **Coolify** con **long polling**: nessun webhook, nessun dominio e nessuna porta da esporre.

## Sicurezza (il punto centrale)

1. **Il proprietario è definito solo da `OWNER_TELEGRAM_ID`** (variabile d'ambiente). Non può essere cambiato con comandi Telegram. Se la variabile manca, il bot si rifiuta di partire.
2. **Un solo gruppo attivo**: il proprietario lo abilita con `/enable` dentro il gruppo (o con `/enable <chatId>` in privato). Abilitando un altro gruppo, il precedente viene disautorizzato.
3. **Chat non autorizzate = silenzio totale**: il bot ignora i messaggi senza rispondere, quindi non rivela nulla.
4. **Comandi administrativi riservati al proprietario** anche dentro il gruppo autorizzato: `/radio`, `/upload`, `/setapiurl`, `/setstation`, `/setkey`, `/testapi`, `/apiconfig`, `/audit`, `/chatid`, `/enable`, `/disable`.
5. **Chiave API mai in chiaro**: viene mostrata mascherata, non finisce nei log e il file `state.json` viene salvato con permessi `0600`.
6. **Audit** delle azioni (ultime 200) consultabile con `/audit`.
7. **Conferma interattiva** prima di start/stop/restart: il pulsante è valido solo per il proprietario e scade dopo 2 minuti.

## Comandi

### Gruppo autorizzato (e proprietario)

| Comando | Funzione |
|---|---|
| `/start`, `/aiuto` | Introduzione e aiuto |
| `/status` | Stato AzuraCast, backend/frontend, ascoltatori, DJ live |
| `/nowplaying` | Brano attuale, copertina, tempo rimasto, ascoltatori |
| `/storia [giorni]` | Storico brani (1-7 giorni) |
| `/stations` | Lista stazioni |
| `/playlists [id\|nome]` | Playlist create e dettagli |
| `/schedule` | Eventi dello scheduler (sola lettura) |
| `/log [chiave] [righe]` | LOG di AzuraCast |

### Solo proprietario

| Comando | Funzione |
|---|---|
| `/chatid` | Mostra l'ID della chat corrente |
| `/enable [id]` | Autorizza un solo gruppo |
| `/disable` | Revoca l'autorizzazione |
| `/radio start\|stop\|restart` | Controllo stazione (con conferma) |
| `/upload [idPlaylist]` | Invia un audio e lo assegna a una playlist |
| `/apiconfig` | Configurazione (chiave mascherata) |
| `/setapiurl <url>` | Cambia URL API (solo HTTPS) |
| `/setstation <id\|shortcode>` | Cambia stazione (risolta in ID numerico) |
| `/setkey <chiave>` / `/setkey clear` | Imposta/rimuove la chiave API |
| `/testapi` | Verifica chiave e connessione |
| `/audit [n]` | Ultime azioni registrate |

## Deploy in Coolify

1. Crea una nuova applicazione **Dockerfile** dal repository.
2. Variabili d'ambiente:
   ```env
   TELEGRAM_BOT_TOKEN=123456789:AA...
   OWNER_TELEGRAM_ID=123456789
   AZURACAST_API_URL=https://radio.xxxlatinradio.it/api
   AZURACAST_STATION=xxx_latin_radio
   AZURACAST_API_KEY=
   DATA_DIR=/app/data
   TZ=Europe/Rome
   ```
   `AZURACAST_API_KEY` può restare vuota: la imposti poi con `/setkey` (viene salvata in `/app/data/state.json`).
3. Aggiungi un **volume persistente** `/app/data`. È fondamentale: contiene il gruppo autorizzato, la configurazione e la chiave.
4. Se vuoi caricare file audio **dal gruppo**, disattiva la privacy mode: da `@BotFather` → `/setprivacy` → scegli il bot → **Disable**. In chat privata funziona comunque sempre.
5. **Non** configurare dominio, porta o healthcheck HTTP: il bot usa long polling.
6. Dopo il deploy, scrivi `/chatid` al bot in privato, poi `/enable <id>` (oppure `/enable` direttamente nel gruppo).

### Come ricavare l'ID del proprietario

Scrivi a `@userinfobot` su Telegram, oppure avvia una chat privata con il bot e invia `/chatid` — ma attenzione: `/chatid` è riservato al proprietario, quindi la prima volta ti serve l'ID da `@userinfobot` per impostare `OWNER_TELEGRAM_ID`.

### chiave API AzuraCast

In AzuraCast: **menu utente → My API Keys → crea**. La chiave viene mostrata **una sola volta**. Incollala con `/setkey <chiave>`. La chiave eredita i permessi dell'utente che l'ha creata: per il bot conviene usare un utente con permessi minimi, non admin, se ti bastano le operazioni che vuoi fare.

## Sviluppo locale

```bash
cp .env.example .env
npm install
npm run dev
```

Il file `.env` locale è ignorato da git. Lo stato va in `./data/state.json`.

## Limiti noti dell'API AzuraCast 0.24.1

- **Scheduler**: l'API espone solo `GET /station/{id}/playlists/schedule`. Non esiste un endpoint documentato per creare/modificare eventi: il bot può solo **mostrarli**. La creazione va fatta nella web UI.
- **Now playing**: `is_online` può essere `true` con `played_at` vecchio di giorni. Il bot ricalcola `elapsed`/`remaining` con `/api/time` e mostra un avviso se i dati sono vecchi, così non annuncia brani "fantasma".
- **Upload Telegram**: il Bot API cloud limita il download a ~20 MB; il bot accetta file fino a 19 MB.
- **Assegnazione media**: usa `PUT /station/{id}/file/{mediaId}` con `playlists: [id...]`; se il server richiede l'oggetto completo, il bot lo recupera e lo reinvia con il solo campo modificato.
- **Richieste brani**: disattivate sulla tua stazione (`requests_enabled = false`), quindi non implementate.

Dettagli tecnici in [`docs/AZURACAST_API.md`](docs/AZURACAST_API.md).
