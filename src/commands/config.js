import { bold, chunk, code, esc, timestamp, trim } from '../format.js';
import { guard } from '../security.js';
import { audit, getState, maskKey, saveState } from '../state.js';

const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };

function normalizeUrl(raw) {
  const url = new URL(String(raw).trim());
  if (url.username || url.password) throw new Error('l’URL non deve contenere credenziali');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw new Error('serve un URL https (http solo per localhost)');
  }
  url.pathname = url.pathname.replace(/\/+$/, '');
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/$/, '');
}

export function registerConfig(bot, { safe, api }) {
  bot.command('apiconfig', guard({ ownerOnly: true }), safe(async (ctx) => {
    const state = getState();
    await ctx.reply(
      [
        bold('⚙️ Configurazione API'),
        '',
        `URL API: ${code(state.api.url)}`,
        `Stazione: ${code(state.api.station || '(non impostata)')}`,
        `Chiave API: ${code(maskKey(state.api.key))}`,
        `Gruppo autorizzato: ${code(state.allowedChatId ?? 'nessuno')}`,
        `Proprietario: ${code(ctx.from.id)}`,
        state.updatedAt ? `Ultima modifica: ${timestamp(state.updatedAt)}` : '',
        '',
        'La chiave non viene mai mostrata per intero né scritta nei log.',
      ].filter(Boolean).join('\n'),
      HTML,
    );
  }, '/apiconfig'));

  bot.command('setapiurl', guard({ ownerOnly: true }), safe(async (ctx) => {
    const raw = String(ctx.match || '').trim();
    if (!raw) {
      await ctx.reply(`Uso: ${code('/setapiurl https://radio.xxxlatinradio.it/api')}`, HTML);
      return;
    }
    const url = normalizeUrl(raw);
    getState().api.url = url;
    await saveState();
    audit(ctx.from.id, '/setapiurl', 'ok', url);
    await ctx.reply([bold('✅ URL API aggiornato'), code(url), '', `Verifica con ${code('/testapi')}.`].join('\n'), HTML);
  }, '/setapiurl'));

  bot.command('setstation', guard({ ownerOnly: true }), safe(async (ctx) => {
    const arg = String(ctx.match || '').trim();
    if (!arg) {
      const stations = await api.stations();
      const list = Array.isArray(stations)
        ? stations.map((s) => `• ${code(s.id)} — ${esc(s.name || '')} (${esc(s.shortcode || '')})`).join('\n')
        : '';
      await ctx.reply([`Uso: ${code('/setstation <id|shortcode>')}`, '', list].join('\n'), HTML);
      return;
    }
    const stations = await api.stations();
    const match = (Array.isArray(stations) ? stations : []).find(
      (s) => String(s.id) === arg || String(s.shortcode || '').toLowerCase() === arg.toLowerCase(),
    );
    if (!match) {
      await ctx.reply(`❌ Stazione ${esc(arg)} non trovata. Usa ${code('/stations')} per vedere gli ID.`, HTML);
      return;
    }
    getState().api.station = String(match.id);
    await saveState();
    audit(ctx.from.id, '/setstation', 'ok', `${match.id} (${match.shortcode})`);
    await ctx.reply(
      `✅ Stazione impostata: ${bold(match.name || String(match.id))} · ID ${code(match.id)}`,
      HTML,
    );
  }, '/setstation'));

  bot.command('setkey', guard({ ownerOnly: true }), safe(async (ctx) => {
    const raw = String(ctx.match || '').trim();
    if (!raw) {
      await ctx.reply(
        [
          `Uso: ${code('/setkey <chiave>')}`,
          `Per rimuoverla: ${code('/setkey clear')}`,
          '',
          `Chiave attuale: ${code(maskKey(getState().api.key))}`,
        ].join('\n'),
        HTML,
      );
      return;
    }
    const clearing = ['clear', 'none', 'del', '-'].includes(raw.toLowerCase());
    getState().api.key = clearing ? '' : raw;
    await saveState();
    audit(ctx.from.id, '/setkey', 'ok', clearing ? 'chiave rimossa' : 'chiave aggiornata');
    await ctx.reply(
      clearing
        ? '✅ Chiave API rimossa.'
        : `✅ Chiave API aggiornata: ${code(maskKey(raw))}\n\nVerifica con ${code('/testapi')}.`,
      HTML,
    );
  }, '/setkey'));

  bot.command('testapi', guard({ ownerOnly: true }), safe(async (ctx) => {
    const state = getState();
    if (!state.api.key) {
      await ctx.reply(`❌ Nessuna chiave configurata. Usa ${code('/setkey <chiave>')}.`, HTML);
      return;
    }
    let identity = '';
    let error = '';
    try {
      const me = await api.me();
      identity = [me?.username, me?.name, me?.email].filter(Boolean).join(' · ');
    } catch (err) {
      error = err.message;
      try {
        const lists = await api.playlists();
        identity = `Accesso verificato (${Array.isArray(lists) ? lists.length : 0} playlist)`;
        error = '';
      } catch (err2) {
        error = err2.message;
      }
    }
    if (error) {
      await ctx.reply(`❌ Test fallito: ${esc(trim(error, 300))}`, HTML);
      return;
    }
    await ctx.reply(
      [bold('✅ API OK'), '', `URL: ${code(state.api.url)}`, `Stazione: ${code(state.api.station)}`, identity ? `Utente: ${esc(identity)}` : '']
        .filter(Boolean).join('\n'),
      HTML,
    );
  }, '/testapi'));

  bot.command('audit', guard({ ownerOnly: true }), safe(async (ctx) => {
    const n = Math.min(50, Math.max(1, Number(String(ctx.match || '').trim()) || 15));
    const entries = getState().audit.slice(-n).reverse();
    if (!entries.length) {
      await ctx.reply('📭 Nessuna azione registrata.', HTML);
      return;
    }
    const icon = { ok: '✅', denied: '⛔', error: '⚠️' };
    const lines = [bold(`📝 Audit — ultime ${n} azioni`), ''];
    for (const e of entries) {
      lines.push(`${icon[e.outcome] || '•'} ${timestamp(e.ts)} · ${esc(e.actor ?? '?')} · ${code(e.command)}`);
      if (e.detail) lines.push(`   ${esc(trim(e.detail, 160))}`);
    }
    for (const part of chunk(lines.join('\n'))) await ctx.reply(part, HTML);
  }, '/audit'));
}
