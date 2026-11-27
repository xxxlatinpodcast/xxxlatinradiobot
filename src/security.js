import { config } from './config.js';
import { audit, getState, redact } from './state.js';

export function isOwner(ctx) {
  return Boolean(ctx.from?.id) && ctx.from.id === config.ownerId;
}

export function isAllowedChat(ctx) {
  const allowed = getState().allowedChatId;
  return Boolean(allowed) && Boolean(ctx.chat?.id) && ctx.chat.id === allowed;
}

export function commandName(ctx) {
  if (ctx.message?.text) {
    const found = ctx.message.text.trim().match(/^\/([A-Za-z0-9_]+)/);
    if (found) return found[1].toLowerCase();
  }
  if (ctx.callbackQuery?.data) return `callback:${String(ctx.callbackQuery.data).split(':')[0]}`;
  return ctx.updateType || 'update';
}

/**
 * Blocca silenziosamente tutto cio' che non e' autorizzato.
 * - ownerOnly: solo OWNER_TELEGRAM_ID (in qualsiasi chat)
 * - altrimenti: owner oppure unico gruppo autorizzato
 */
export function guard({ ownerOnly = false } = {}) {
  return async (ctx, next) => {
    const owner = isOwner(ctx);
    const allowed = !ownerOnly && isAllowedChat(ctx);
    if (!owner && !allowed) {
      audit(ctx.from?.id, commandName(ctx), 'denied', `chat=${ctx.chat?.id ?? '?'}`);
      return;
    }
    audit(ctx.from?.id, commandName(ctx), 'ok', `chat=${ctx.chat?.id ?? '?'}`);
    await next();
  };
}

export function safe(handler, label) {
  return async (ctx) => {
    try {
      await handler(ctx);
    } catch (err) {
      const message = redact(err?.message || 'Errore sconosciuto');
      console.error(`[error] ${label}: ${message}`);
      audit(ctx.from?.id, label, 'error', message);
      try {
        await ctx.reply(`⚠️ Errore: ${message.slice(0, 400)}`);
      } catch {
        /* non riesco a rispondere: va bene */
      }
    }
  };
}
