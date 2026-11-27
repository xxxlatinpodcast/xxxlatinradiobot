import { randomBytes } from 'node:crypto';

const store = new Map();

function sweep() {
  const now = Date.now();
  for (const [token, record] of store) {
    if (record.expiresAt <= now) store.delete(token);
  }
}

export function createPending(type, ownerId, data = {}, ttlMs = 10 * 60_000) {
  sweep();
  const token = randomBytes(6).toString('hex');
  store.set(token, { token, type, ownerId, data, expiresAt: Date.now() + ttlMs });
  return token;
}

export function getPending(token, ownerId) {
  sweep();
  const record = store.get(String(token || ''));
  if (!record || record.ownerId !== ownerId) return null;
  return record;
}

export function updatePending(token, patch) {
  const record = store.get(String(token || ''));
  if (!record) return null;
  record.data = { ...record.data, ...patch };
  return record;
}

export function deletePending(token) {
  store.delete(String(token || ''));
}

export function findPendingByOwner(ownerId, type) {
  sweep();
  for (const record of store.values()) {
    if (record.ownerId === ownerId && record.type === type) return record;
  }
  return null;
}
