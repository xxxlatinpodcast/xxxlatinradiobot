import { InlineKeyboard } from 'grammy';
import { bold, code, esc, trim } from '../format.js';
import { guard, isOwner } from '../security.js';
import { audit } from '../state.js';
import { createPending, deletePending, getPending } from '../pending.js';

const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };

const ACTIONS = {
  start: { label: 'avvio', steps: [['frontend', 'start'], ['backend', 'start']] },
  stop: { label: 'arresto', steps: [['backend', 'stop'], ['frontend', 'stop']] },
  restart: { label: 'riavvio', steps: [['restart']] },
};

async function runAction(api, action) {
  const spec = ACTIONS[action];
  const done = [];
  for (const step of spec.steps) {
    if (step[0] === 'restart') await api.restart();
    else if (step[0] === 'frontend') await api.frontend(undefined, step[1]);
    else await api.backend(undefined, step[1]);
    done.push(step.join('/'));
  }
  return done;
}

export function registerControl(bot, { safe, api }) {
  bot.command('radio', guard({ ownerOnly: true }), safe(async (ctx) => {
    const action = String(ctx.match || '').trim().toLowerCase();
    if (!ACTIONS[action]) {
      await ctx.reply(
        [
          bold('🎛️ Controllo radio'),
          '',
          `Uso: ${code('/radio start')} · ${code('/radio stop')} · ${code('/radio restart')}`,
          '',
          'Comando riservato al proprietario.',
        ].join('\n'),
        HTML,
      );
      return;
    }
    const token = createPending('radio', ctx.from.id, { action }, 120_000);
    const keyboard = new InlineKeyboard()
      .text('✅ Conferma', `radio:${token}:yes`)
      .text('❌ Annulla', `radio:${token}:no`);
    await ctx.reply(
      [
        bold('⚠️ Conferma operazione'),
        '',
        `Vuoi eseguire <b>${esc(ACTIONS[action].label)}</b> della stazione?`,
        'La conferma scade tra 2 minuti.',
      ].join('\n'),
      { ...HTML, reply_markup: keyboard },
    );
  }, '/radio'));

  bot.callbackQuery(/^radio:([a-f0-9]{12}):(yes|no)$/, safe(async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (!isOwner(ctx)) return;
    const [, token, choice] = ctx.match;
    const pending = getPending(token, ctx.from.id);
    if (!pending || pending.type !== 'radio') {
      await ctx.editMessageText('⏳ Conferma scaduta. Riprova con /radio.', HTML).catch(() => {});
      return;
    }
    deletePending(token);
    if (choice === 'no') {
      await ctx.editMessageText('❌ Operazione annullata.', HTML).catch(() => {});
      audit(ctx.from.id, '/radio', 'denied', `annullata: ${pending.data.action}`);
      return;
    }

    const action = pending.data.action;
    const done = await runAction(api, action);
    audit(ctx.from.id, '/radio', 'ok', action);
    await ctx.editMessageText(
      [bold(`✅ ${ACTIONS[action].label} eseguito`), '', `Azioni: ${esc(done.join(', '))}`].join('\n'),
      HTML,
    ).catch(async () => {
      await ctx.reply(bold(`✅ ${ACTIONS[action].label} eseguito`), HTML);
    });
  }, 'callback:/radio'));
}
