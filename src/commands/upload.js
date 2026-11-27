import { InlineKeyboard } from 'grammy';
import { config } from '../config.js';
import { bold, code, esc, trim } from '../format.js';
import { guard, isOwner } from '../security.js';
import { audit } from '../state.js';
import {
  createPending,
  deletePending,
  findPendingByOwner,
  getPending,
  updatePending,
} from '../pending.js';

const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
const MAX_BYTES = 19 * 1024 * 1024;
const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|wma|aiff?)$/i;

function safeName(name) {
  const cleaned = String(name || '')
    .replace(/^.*[\\/]/, '')
    .replace(/[^\w.\-()\[\] ]+/g, '_')
    .trim()
    .slice(0, 120);
  return cleaned || 'upload.mp3';
}

function buildKeyboard(data) {
  const kb = new InlineKeyboard();
  for (const p of data.playlists) {
    const active = data.selected.includes(p.id);
    kb.text(`${active ? '✅' : '⬜'} ${trim(p.name || `Playlist ${p.id}`, 48)}`.slice(0, 60), `upl:${data.token}:p:${p.id}`).row();
  }
  kb.text('✅ Conferma', `upl:${data.token}:confirm`).text('⏭ Salta', `upl:${data.token}:skip`);
  return kb;
}

async function assignToPlaylists(api, mediaId, ids) {
  try {
    return await api.updateFile(undefined, mediaId, { playlists: ids });
  } catch {
    // Alcune versioni vogliono l'oggetto completo: recupero e rinvio con il solo campo cambiato.
    const file = await api.file(undefined, mediaId);
    const payload = { ...file, playlists: ids };
    delete payload.links;
    return api.updateFile(undefined, mediaId, payload);
  }
}

export function registerUpload(bot, { safe, api }) {
  bot.command('upload', guard({ ownerOnly: true }), safe(async (ctx) => {
    const arg = String(ctx.match || '').trim();
    const playlistId = /^\d+$/.test(arg) ? Number(arg) : null;
    createPending('upload', ctx.from.id, { playlistId }, 10 * 60_000);
    await ctx.reply(
      [
        bold('⬆️ Caricamento media'),
        '',
        'Invia ora un <b>file audio</b> (mp3, m4a, flac, ogg, wav; max 19 MB).',
        playlistId
          ? `Dopo il caricamento lo assegnerò alla playlist #${playlistId}.`
          : 'Dopo il caricamento potrai scegliere le playlist a cui assegnarlo.',
        '',
        'Sessione valida 10 minuti.',
      ].join('\n'),
      HTML,
    );
  }, '/upload'));

  const receiveFile = safe(async (ctx) => {
    if (!isOwner(ctx)) return;
    const session = findPendingByOwner(ctx.from.id, 'upload');
    if (!session) return;

    const media = ctx.message?.document || ctx.message?.audio;
    if (!media) return;
    deletePending(session.token);

    const filename = safeName(
      media.file_name || ctx.message?.audio?.file_name ||
      [ctx.message?.audio?.performer, ctx.message?.audio?.title].filter(Boolean).join(' - ') ||
      'upload.mp3',
    );
    const mime = String(media.mime_type || ctx.message?.audio?.mime_type || 'audio/mpeg');
    if (!AUDIO_EXT.test(filename) && !mime.startsWith('audio/')) {
      await ctx.reply('❌ Il file non sembra audio. Formati ammessi: mp3, m4a, flac, ogg, wav.', HTML);
      return;
    }
    if (media.file_size && media.file_size > MAX_BYTES) {
      await ctx.reply('❌ File troppo grande per il Bot API di Telegram (max 19 MB).', HTML);
      return;
    }

    await ctx.reply('⬇️ Download del file da Telegram…', HTML);
    const fileInfo = await ctx.getFile();
    if (!fileInfo?.file_path) throw new Error('Telegram non ha restituito il percorso del file');
    const url = `https://api.telegram.org/file/bot${config.botToken}/${fileInfo.file_path}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`download Telegram HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_BYTES) {
      await ctx.reply('❌ File troppo grande (max 19 MB).', HTML);
      return;
    }

    await ctx.reply(`⬆️ Upload di ${esc(filename)} su AzuraCast…`, HTML);
    await api.uploadFile(undefined, buffer, filename, mime);

    const files = await api.files();
    const found = (Array.isArray(files) ? files : []).find(
      (f) => f.path === filename || String(f.path || '').endsWith(`/${filename}`),
    );
    if (!found?.id) {
      audit(ctx.from.id, '/upload', 'ok', `caricato ${filename}, ID non trovato`);
      await ctx.reply('✅ File caricato, ma non sono riuscito a individuare il suo ID per assegnarlo a una playlist.', HTML);
      return;
    }

    const playlists = await api.playlists();
    const available = (Array.isArray(playlists) ? playlists : [])
      .slice(0, 20)
      .map((p) => ({ id: Number(p.id), name: String(p.name || `Playlist ${p.id}`) }));

    const forced = available.find((p) => p.id === session.data.playlistId);
    if (session.data.playlistId && !forced) {
      await ctx.reply(`⚠️ Playlist #${session.data.playlistId} non trovata. Procedo senza assegnazione.`, HTML);
    }
    if (forced) {
      await assignToPlaylists(api, found.id, [forced.id]);
      audit(ctx.from.id, '/upload', 'ok', `${filename} -> playlist ${forced.id}`);
      await ctx.reply(`✅ File ${code(filename)} caricato e assegnato a ${bold(forced.name)}.`, HTML);
      return;
    }

    const token = createPending('assign', ctx.from.id, {
      mediaId: found.id,
      fileName: filename,
      selected: [],
      playlists: available,
    });
    updatePending(token, { token });
    audit(ctx.from.id, '/upload', 'ok', `${filename} caricato (id ${found.id}), in attesa di assegnazione`);
    await ctx.reply(
      [
        bold('✅ File caricato'),
        `${code(filename)} · media ID ${code(found.id)}`,
        '',
        'Seleziona le playlist (più selezioni possibili):',
      ].join('\n'),
      { ...HTML, reply_markup: buildKeyboard(getPending(token, ctx.from.id).data) },
    );
  }, '/upload:file');

  bot.on('message:document', guard({ ownerOnly: true }), receiveFile);
  bot.on('message:audio', guard({ ownerOnly: true }), receiveFile);

  bot.callbackQuery(/^upl:([a-f0-9]{12}):(p|confirm|skip):?(\d*)$/, safe(async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (!isOwner(ctx)) return;
    const [, token, action, value] = ctx.match;
    const pending = getPending(token, ctx.from.id);
    if (!pending || pending.type !== 'assign') {
      await ctx.editMessageText('⏳ Sessione scaduta. Riprova con /upload.', HTML).catch(() => {});
      return;
    }

    if (action === 'p') {
      const id = Number(value);
      const selected = new Set(pending.data.selected || []);
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      updatePending(token, { selected: [...selected] });
      await ctx.editMessageReplyMarkup({ reply_markup: buildKeyboard(getPending(token, ctx.from.id).data) }).catch(() => {});
      return;
    }

    deletePending(token);
    if (action === 'skip') {
      await ctx.editMessageText(
        `✅ File ${esc(pending.data.fileName)} caricato senza assegnazione a playlist.`,
        HTML,
      ).catch(() => {});
      audit(ctx.from.id, '/upload', 'ok', `${pending.data.fileName}: assegnazione saltata`);
      return;
    }

    const ids = pending.data.selected || [];
    if (!ids.length) {
      await ctx.answerCallbackQuery({ text: 'Seleziona almeno una playlist', show_alert: false }).catch(() => {});
      const again = getPending(token, ctx.from.id) || createPending('assign', ctx.from.id, pending.data);
      updatePending(again.token, { token: again.token });
      const fresh = getPending(again.token, ctx.from.id);
      await ctx.editMessageReplyMarkup({ reply_markup: buildKeyboard(fresh.data) }).catch(() => {});
      return;
    }

    await assignToPlaylists(api, pending.data.mediaId, ids);
    const names = pending.data.playlists.filter((p) => ids.includes(p.id)).map((p) => p.name);
    audit(ctx.from.id, '/upload', 'ok', `${pending.data.fileName} -> ${ids.join(',')}`);
    await ctx.editMessageText(
      [bold('✅ Assegnazione completata'), `${code(pending.data.fileName)} → ${esc(names.join(', '))}`].join('\n'),
      HTML,
    ).catch(() => {});
  }, 'callback:/upload'));
}
