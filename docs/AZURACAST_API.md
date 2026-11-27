# AzuraCast API — cheat sheet (versione 0.24.1)

Fonte: `https://radio.xxxlatinradio.it/api/openapi.yml` della installazione reale.

## Base

- Base URL: `https://radio.xxxlatinradio.it/api`
- Stazione: `id = 1`, shortcode `xxx_latin_radio`, nome `xXx Latin Radio`
- Frontend `icecast`, backend `liquidsoap`, timezone `Europe/Rome`
- `requests_enabled = false`, `hls_enabled = false`
- Mount: `/radio.mp3`, 192 kbps, mp3
- Player pubblico: `https://radio.xxxlatinradio.it/public/xxx_latin_radio`

## Autenticazione

Gli endpoint pubblici non richiedono chiave. Gli altri accettano:

```http
Authorization: Bearer <KEY>
```

oppure `X-API-Key: <KEY>`. La chiave si crea da **My API Keys** nella web UI e viene mostrata una sola volta.

Il parametro `station_id` accetta sia ID numerico che shortcode; il bot salva sempre l'ID numerico risolto da `/stations`.

## Endpoint usati dal bot

| Metodo | Endpoint | Auth | Note |
|---|---|---|---|
| GET | `/status` | no | `{online, timestamp}` |
| GET | `/time` | no | timestamp server, usato per ricalcolare elapsed/remaining |
| GET | `/stations` | no | array stazioni |
| GET | `/nowplaying/{station}` | no | fonte principale |
| GET | `/station/{id}/schedule?rows=5` | no | prossimi eventi pubblici |
| GET | `/frontend/account/me` | sì | verifica chiave |
| GET | `/station/{id}/status` | sì | `{backendRunning, frontendRunning}` |
| GET | `/station/{id}/history?start=...` | sì | storico; filtro con data ISO |
| GET | `/station/{id}/playlists` | sì | playlist create |
| GET | `/station/{id}/playlist/{playlistId}` | sì | dettagli playlist |
| GET | `/station/{id}/playlists/schedule` | sì | eventi scheduler (solo lettura) |
| GET | `/station/{id}/logs` | sì | array `{key, name, path, tail}` |
| GET | `/station/{id}/log/{key}` | sì | `{contents, eof, position}` |
| GET | `/station/{id}/files` | sì | libreria media, per trovare l'ID dopo l'upload |
| GET | `/station/{id}/file/{mediaId}` | sì | dettagli file |
| PUT | `/station/{id}/file/{mediaId}` | sì | assegnazione playlist |
| POST | `/station/{id}/files/upload` | sì | multipart, campo `file` |
| POST | `/station/{id}/frontend/{start\|stop\|reload\|restart}` | sì | controllo frontend |
| POST | `/station/{id}/backend/{skip\|disconnect\|start\|stop\|reload\|restart}` | sì | controllo backend |
| POST | `/station/{id}/restart` | sì | riavvio tutti i servizi |

## Struttura `/nowplaying/{station}`

```jsonc
{
  "station": { "id": 1, "name": "...", "shortcode": "...", "listen_url": "...", "public_player_url": "..." },
  "listeners": { "total": 0, "unique": 0, "current": 0 },
  "live": { "is_live": false, "streamer_name": "", "broadcast_start": null, "art": null },
  "now_playing": {
    "sh_id": 138,
    "played_at": 1794922086,
    "duration": 105,
    "playlist": "test",
    "song": { "id": "...", "text": "Artista - Titolo", "artist": "...", "title": "...", "art": "..." },
    "elapsed": 105,
    "remaining": 0
  },
  "song_history": [ /* stessi campi di now_playing, senza elapsed/remaining */ ],
  "is_online": true,
  "cache": null
}
```

### Tempo

`elapsed` e `remaining` arrivano dalla cache e possono essere sbagliati. Il bot li ricalcola:

```js
age = serverNow - played_at
elapsed = Math.min(Math.max(age, 0), duration)
remaining = duration - elapsed
```

Se `age > duration + 300` il bot segnala che i dati sembrano vecchi (caso reale osservato: `played_at` vecchio di ~9,8 giorni con `is_online: true`).

## Scheduler — limite importante

Lo OpenAPI espone **solo**:

- `GET /station/{id}/playlists/schedule` → eventi con `start`, `end`, `title`, `type`, `edit_url`
- `GET /station/{id}/schedule` → eventi pubblici con `start_timestamp`, `title`, `is_now`

Non esiste un endpoint documentato per creare, modificare o cancellare eventi di scheduling. Il bot può quindi solo visualizzarli. Per crearli serve la web UI di AzuraCast.

## Upload e assegnazione a playlist

1. `POST /station/{id}/files/upload` con `multipart/form-data`, campo `file`.
2. La risposta non garantisce l'ID del media: il bot cerca il file in `GET /station/{id}/files` confrontando il `path`.
3. `PUT /station/{id}/file/{mediaId}` con body:

```json
{ "playlists": [1, 3] }
```

Lo schema `Api_StationMedia` dichiara `playlists` come array di interi con `writeOnly: true`.

## Log

`GET /station/{id}/logs` restituisce array di `{key, name, path, tail}`. Per leggere: `GET /station/{id}/log/{key}`. Non ci sono parametri di paginazione nello spec, quindi il bot taglia le ultime N righe localmente.

## Realtime (non usato in questa fase)

- WebSocket: `wss://radio.xxxlatinradio.it/api/live/nowplaying/websocket`
- Subscribe: `{"subs":{"station:xxx_latin_radio":{"recover":true}}}`
- Update in `pub.data.np`
- SSE: `/api/live/nowplaying/sse?cf_connect=...`
