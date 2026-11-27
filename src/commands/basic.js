import { bold, code, esc } from '../format.js';
import { getState, saveState, audit } from '../state.js';
import { guard, isOwner } from '../security.js';

const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };

export function registerBasic(bot, { safe }) {
  bot.command('start', guard(), safe(async (ctx) => {
    const owner = isOwner(ctx);
    const state = getState();
    const text = owner
      ? [
          `${bold('🤖 xXx Latin Radio Bot')}`,
          '',
          'Sei il <b>proprietario</b>: puoi usare tutti i comandi, anche in chat privata.',
          '',
          'Per autorizzare il gruppo:',
          `1️⃣ Vai nel gruppo e invia ${code('/chatid')} (oppure qui in privato con ${code('/chatid <id>')}).`,
          `2️⃣ Nel gruppo invia ${code('/enable')}, oppure in privato ${code('/enable <id>')}.`,
          '',
          `Gruppo attualmente autorizzato: ${state.allowedChatId ? code(state.allowedChatId) : '<b>nessuno</b>'}`,
          '',
          `Vedi ${code('/aiuto')} per l'elenco comandi.`,
        ].join('\n')
      : [
          `${bold('🤖 xXx Latin Radio Bot')}`,
          '',
          'Questo gruppo è autorizzato. Comandi disponibili:',
          `${code('/status')} · ${code('/nowplaying')} · ${code('/storia')} · ${code('/stations')}`,
          `${code('/playlists')} · ${code('/schedule')} · ${code('/log')}`,
          '',
          'I comandi che modificano AzuraCast sono riservati al proprietario.',
        ].join('\n');
    await ctx.reply(text, HTML);
  }, '/start'));

  bot.command('aiuto', guard(), safe(async (ctx) => {
    const owner = isOwner(ctx);
    const lines = [
      bold('🤖 xXx Latin Radio Bot — aiuto'),
      '',
      bold('🔒 Sicurezza'),
      '• Solo il proprietario può autorizzare un gruppo.',
      '• Il bot lavora in <b>un solo gruppo alla volta</b>.',
      '• I comandi che modificano AzuraCast restano riservati al proprietario anche nel gruppo.',
      '• Le chat non autorizzate vengono ignorate silenziosamente.',
      '',
      bold('📖 Comandi nel gruppo autorizzato'),
      `${code('/status')} — stato AzuraCast, stazione e ascoltatori`,
      `${code('/nowplaying')} — brano in riproduzione e copertina`,
      `${code('/storia [giorni]')} — storico brani (max 7)`,
      `${code('/stations')} — lista stazioni`,
      `${code('/playlists [id|nome]')} — playlist create`,
      `${code('/schedule')} — scheduler delle playlist`,
      `${code('/log [chiave] [righe]')} — LOG di AzuraCast`,
      '',
      bold('🔧 Comandi del proprietario (anche in privato)'),
      `${code('/radio start|stop|restart')} — controllo radio`,
      `${code('/upload [idPlaylist]')} — carica un file e lo assegna a una playlist`,
      `${code('/apiconfig')} — configurazione API (chiave mascherata)`,
      `${code('/setapiurl <url>')} · ${code('/setstation <id>')} · ${code('/setkey <chiave>')}`,
      `${code('/testapi')} — verifica chiave e connessione`,
      `${code('/audit [n]')} — registro azioni del bot`,
      `${code('/chatid')} · ${code('/enable [id]')} · ${code('/disable')}`,
    ];
    if (!owner) lines.push('', 'Per i comandi amministrativi scrivi al proprietario.');
    await ctx.reply(lines.join('\n'), HTML);
  }, '/aiuto'));

  // /help come alias
  bot.command('help', guard(), safe(async (ctx) => {
    await ctx.reply(`Usa ${code('/aiuto')} per l'elenco comandi.`, HTML);
  }, '/help'));

  bot.command('chatid', guard({ ownerOnly: true }), safe(async (ctx) => {
    const chat = ctx.chat;
    const state = getState();
    await ctx.reply(
      [
        bold('🆔 ID chat'),
        '',
        `ID: ${code(chat.id)}`,
        `Tipo: ${esc(chat.type)}`,
        chat.title ? `Titolo: ${esc(chat.title)}` : '',
        '',
        state.allowedChatId === chat.id
          ? '✅ Questa è la chat autorizzata.'
          : `⚠️ Autorizzata ora: ${state.allowedChatId ? code(state.allowedChatId) : '<b>nessuna</b>'}.`,
        '',
        `Per abilitarla: ${code(`/enable ${chat.id}`)}`,
      ].filter(Boolean).join('\n'),
      HTML,
    );
  }, '/chatid'));

  bot.command('enable', guard({ ownerOnly: true }), safe(async (ctx) => {
    const arg = String(ctx.match || '').trim();
    let id = ctx.chat.id;
    if (arg) {
      if (!/^-?\d+$/.test(arg)) {
        await ctx.reply(`❌ ID non valido. Esempio: ${code('/enable -1001234567890')}`, HTML);
        return;
      }
      id = Number(arg);
    }
    const previous = getState().allowedChatId;
    getState().allowedChatId = id;
    await saveState();
    audit(ctx.from?.id, '/enable', 'ok', `allowedChatId=${id} (precedente=${previous ?? 'nessuno'})`);
    await ctx.reply(
      [
        '✅ <b>Gruppo autorizzato</b>',
        `ID: ${code(id)}`,
        previous && previous !== id ? `Il gruppo precedente (${code(previous)}) non risponderà più.` : '',
        '',
        'Il bot risponderà solo qui (e a te in privato).',
      ].filter(Boolean).join('\n'),
      HTML,
    );
  }, '/enable'));

  bot.command('disable', guard({ ownerOnly: true }), safe(async (ctx) => {
    const previous = getState().allowedChatId;
    getState().allowedChatId = null;
    await saveState();
    audit(ctx.from?.id, '/disable', 'ok', `precedente=${previous ?? 'nessuno'}`);
    await ctx.reply(
      previous
        ? `✅ Autorizzazione revocata (${code(previous)}). Il bot non risponderà in alcun gruppo.`
        : 'ℹ️ Nessun gruppo era autorizzato.',
      HTML,
    );
  }, '/disable'));
}
