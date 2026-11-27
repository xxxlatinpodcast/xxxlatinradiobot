import { redact } from './state.js';

export class AzuraCastError extends Error {
  constructor(message, { status = null, endpoint = '' } = {}) {
    super(message);
    this.name = 'AzuraCastError';
    this.status = status;
    this.endpoint = endpoint;
  }
}

export class AzuraCastClient {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this._timeCache = { at: 0, value: null };
  }

  get station() {
    return String(this.getSettings().station || '').trim();
  }

  _url(endpoint, params) {
    const base = String(this.getSettings().url || '').replace(/\/+$/, '');
    if (!base) throw new AzuraCastError('URL API non configurata');
    const url = new URL(`${endpoint.replace(/^\/+/, '')}`, `${base}/`);
    for (const [key, value] of Object.entries(params || {})) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    }
    return url;
  }

  async request(method, endpoint, { body, form, params, auth = true, timeoutMs = 20000 } = {}) {
    const settings = this.getSettings();
    const headers = { Accept: 'application/json' };
    if (auth && settings.key) headers.Authorization = `Bearer ${settings.key}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let response;
    try {
      response = await fetch(this._url(endpoint, params), {
        method,
        headers,
        body: form || (body !== undefined ? JSON.stringify(body) : undefined),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new AzuraCastError(redact(`Richiesta AzuraCast fallita: ${err.message}`), { endpoint });
    }

    const text = await response.text().catch(() => '');
    let data = text;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        /* risposta non JSON: la restituisco come testo */
      }
    }

    if (!response.ok) {
      const message = data?.message || data?.formatted_message || data?.error || `HTTP ${response.status}`;
      throw new AzuraCastError(redact(String(message)), { status: response.status, endpoint });
    }
    return data;
  }

  // ---------- pubblici ----------
  status() {
    return this.request('GET', '/status', { auth: false });
  }

  time() {
    return this.request('GET', '/time', { auth: false });
  }

  async serverNow() {
    const now = Date.now();
    if (now - this._timeCache.at < 60_000 && this._timeCache.value) return this._timeCache.value;
    try {
      const data = await this.time();
      const value = Number(data?.timestamp ?? data?.time ?? Date.now() / 1000);
      this._timeCache = { at: now, value };
      return value;
    } catch {
      return Date.now() / 1000;
    }
  }

  stations() {
    return this.request('GET', '/stations', { auth: false });
  }

  nowPlaying(station = this.station) {
    return this.request('GET', `/nowplaying/${encodeURIComponent(station)}`, { auth: false });
  }

  publicSchedule(station = this.station, rows = 5) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/schedule`, {
      auth: false,
      params: { rows },
    });
  }

  // ---------- autenticati ----------
  me() {
    return this.request('GET', '/frontend/account/me');
  }

  stationStatus(station = this.station) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/status`);
  }

  history(station = this.station, start) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/history`, { params: { start } });
  }

  playlists(station = this.station) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/playlists`);
  }

  playlist(station = this.station, id) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/playlist/${encodeURIComponent(id)}`);
  }

  playlistSchedule(station = this.station) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/playlists/schedule`);
  }

  logs(station = this.station) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/logs`);
  }

  log(station = this.station, key, params) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/log/${encodeURIComponent(key)}`, { params });
  }

  files(station = this.station) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/files`);
  }

  file(station = this.station, id) {
    return this.request('GET', `/station/${encodeURIComponent(station)}/file/${encodeURIComponent(id)}`);
  }

  updateFile(station, id, payload) {
    const target = station === undefined ? this.station : station;
    return this.request('PUT', `/station/${encodeURIComponent(target)}/file/${encodeURIComponent(id)}`, { body: payload });
  }

  restart(station = this.station) {
    return this.request('POST', `/station/${encodeURIComponent(station)}/restart`);
  }

  frontend(station = this.station, action = 'restart') {
    return this.request('POST', `/station/${encodeURIComponent(station)}/frontend/${encodeURIComponent(action)}`);
  }

  backend(station = this.station, action = 'restart') {
    return this.request('POST', `/station/${encodeURIComponent(station)}/backend/${encodeURIComponent(action)}`);
  }

  async uploadFile(station, buffer, filename, mimeType) {
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType || 'application/octet-stream' }), filename);
    return this.request('POST', `/station/${encodeURIComponent(station)}/files/upload`, {
      form,
      timeoutMs: 120_000,
    });
  }
}
