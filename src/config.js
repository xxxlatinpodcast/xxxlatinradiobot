import 'dotenv/config';
import path from 'node:path';

function parseOwnerId(raw) {
  if (!raw) return null;
  const value = String(raw).trim();
  if (!/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function cleanUrl(raw, fallback) {
  const value = String(raw || '').trim().replace(/\/+$/, '');
  return value || fallback;
}

export const config = {
  botToken: String(process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  ownerId: parseOwnerId(process.env.OWNER_TELEGRAM_ID),

  dataDir: String(process.env.DATA_DIR || '').trim() || path.resolve(process.cwd(), 'data'),

  defaultApiUrl: cleanUrl(process.env.AZURACAST_API_URL, 'https://radio.xxxlatinradio.it/api'),
  defaultStation: String(process.env.AZURACAST_STATION || 'xxx_latin_radio').trim(),
  envApiKey: String(process.env.AZURACAST_API_KEY || '').trim(),

  tz: String(process.env.TZ || 'Europe/Rome').trim(),
};

export function validateConfig() {
  const errors = [];
  if (!config.botToken) errors.push('TELEGRAM_BOT_TOKEN mancante');
  if (!config.ownerId) errors.push('OWNER_TELEGRAM_ID mancante o non numerico');
  if (!/^https?:\/\//.test(config.defaultApiUrl)) {
    errors.push('AZURACAST_API_URL deve iniziare con http:// o https://');
  }
  return errors;
}
