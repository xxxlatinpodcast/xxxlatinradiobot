import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { chmodSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

const STATE_FILE = path.join(config.dataDir, 'state.json');
const TMP_FILE = `${STATE_FILE}.tmp`;
const MAX_AUDIT = 200;

function defaults() {
  return {
    version: 1,
    allowedChatId: null,
    api: {
      url: config.defaultApiUrl,
      station: config.defaultStation,
      key: config.envApiKey,
    },
    audit: [],
    createdAt: new Date().toISOString(),
    updatedAt: null,
  };
}

let state = defaults();
let saveQueue = Promise.resolve();

export function getState() {
  return state;
}

export async function initState() {
  await mkdir(config.dataDir, { recursive: true, mode: 0o700 });
  try {
    const raw = await readFile(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('stato non valido');
    const base = defaults();
    const merged = {
      ...base,
      ...parsed,
      api: { ...base.api, ...(parsed.api || {}) },
      audit: Array.isArray(parsed.audit) ? parsed.audit.slice(-MAX_AUDIT) : [],
    };
    // URL e stazione vuoti nei file vecchi vengono riempiti con i default;
    // la chiave vuota invece e' uno stato valido (chiave rimossa dall'utente).
    for (const key of Object.keys(base.api)) {
      if (key !== 'key' && !merged.api[key]) merged.api[key] = base.api[key];
    }
    state = merged;
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      console.error(`[state] lettura stato fallita, uso valori iniziali: ${err.message}`);
    }
    await saveState();
  }
  return state;
}

export function saveState() {
  saveQueue = saveQueue
    .then(async () => {
      state.updatedAt = new Date().toISOString();
      await writeFile(TMP_FILE, JSON.stringify(state, null, 2), { mode: 0o600 });
      await rename(TMP_FILE, STATE_FILE);
      try {
        chmodSync(STATE_FILE, 0o600);
      } catch {
        /* best effort su filesystem che non supportano chmod */
      }
    })
    .catch((err) => {
      console.error(`[state] salvataggio fallito: ${err.message}`);
    });
  return saveQueue;
}

export function maskKey(key) {
  if (!key) return '(nessuna)';
  const value = String(key);
  if (value.length <= 8) return `${value.slice(0, 2)}***${value.slice(-2)}`;
  return `${value.slice(0, 4)}***${value.slice(-4)} (${value.length} caratteri)`;
}

export function redact(text) {
  let out = String(text ?? '');
  const secrets = [state.api.key, config.botToken].filter(Boolean).map(String);
  for (const secret of secrets) {
    if (secret.length >= 4) out = out.split(secret).join('***REDACTED***');
  }
  return out;
}

export function audit(actorId, command, outcome, detail = '') {
  state.audit.push({
    ts: new Date().toISOString(),
    actor: actorId ?? null,
    command: redact(command),
    outcome,
    detail: redact(detail).slice(0, 300),
  });
  if (state.audit.length > MAX_AUDIT) state.audit = state.audit.slice(-MAX_AUDIT);
  void saveState();
}
