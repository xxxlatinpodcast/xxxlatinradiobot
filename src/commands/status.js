import { bold, chunk, code, duration, esc, link, songLabel, timestamp, trim } from '../format.js';
import { getState } from '../state.js';
import { guard } from '../security.js';

const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };

function yesNo(value) {
  return value ? '🟢 attivo' : '🔴 fermo';
}

export function registerStatus(bot, { safe, api }) {
  bot.command('status', guard(), safe(async (ctx) => {
    const sys = await api.status();
    let station = null;
    let stationError = '';
    try {
      station = await api.stationStatus();
    } catch (err) {
      stationError = err.message;
    }

    const lines = [
      bold('📊 Stato AzuraCast'),
      `Sistema: ${sys?.online ? '🟢 online' : '🔴 offline'}`,
      `Rilevato: ${timestamp(sys?.timestamp)}`,
      '',
    ];

    if (station) {
      lines.push(bold('📻 Stazione'));
      lines.push(`Backend (AutoDJ): ${yesNo(station.backendRunning)}`);
      lines.push(`Frontend (stream): ${yesNo(station.frontendRunning)}`);
    } else {
      lines.push(`⚠️ Stato stazione non disponibile: ${trim(stationError, 160)}`);
    }

    try {
      const np = await api.nowPlaying();
      const l = np?.listeners || {};
      lines.push(`Ascoltatori: ${Number(l.total || 0)} totali · ${Number(l.unique || 0)} unici`);
      if (np?.live?.is_live) lines.push(`🎙️ DJ live: ${esc(np.live.streamer_name || 'sconosciuto')}`);
    } catch {
      /* il dato degli ascoltatori e' opzionale */
    }

    await ctx.reply(lines.join('\n'), HTML);
  }, '/status'));

  bot.command('nowplaying', guard(), safe(async (ctx) => {
    const np = await api.nowPlaying();
    const now = await api.serverNow();
    const current = np?.now_playing;

    if (!np?.is_online || !current?.song) {
      await ctx.reply(
        [bold('🔇 Nessun brano in riproduzione'), '', 'Lo stream risulta offline oppure AzuraCast non riporta dati validi.'].join('\n'),
        HTML,
      );
      return;
    }

    const playedAt = Number(current.played_at || 0);
    const total = Math.max(0, Number(current.duration || 0));
    const age = Math.floor(now - playedAt);
    const stale = age > total + 300 || age < -120;
    const elapsed = Math.min(Math.max(age, 0), total);
    const remaining = total - elapsed;

    const lines = [
      bold('🎵 In riproduzione'),
      esc(songLabel(current.song)),
      '',
      `⏱️ ${duration(elapsed)} / ${duration(total)} · rimanenti ${duration(remaining)}`,
      `👥 ${Number(np.listeners?.total || 0)} ascoltatori · ${Number(np.listeners?.unique || 0)} unici`,
    ];
    if (current.playlist) lines.push(`📁 Playlist: ${esc(current.playlist)}`);
    if (playedAt) lines.push(`🕐 Iniziato: ${timestamp(playedAt)}`);
    if (np.live?.is_live) lines.push(`🎙️ DJ live: ${esc(np.live.streamer_name || 'sconosciuto')}`);
    if (stale) {
      lines.push('', '⚠️ <b>Attenzione:</b> i dati sembrano non aggiornati: il brano potrebbe non essere realmente in onda.');
    }
    lines.push('');
    if (np.station?.listen_url) lines.push(link(np.station.listen_url, '▶️ Ascolta'));
    if (np.station?.public_player_url) lines.push(` · ${link(np.station.public_player_url, 'Player')}`);

    const caption = lines.join('\n');
    let art = current.song.art;
    if (art && String(art).startsWith('/')) {
      try {
        art = new URL(String(art), getState().api.url).toString();
      } catch {
        art = null;
      }
    }
    if (art && /^https?:\/\//i.test(art)) {
      try {
        await ctx.replyWithPhoto(art, { caption, ...HTML });
        return;
      } catch {
        /* copertina non valida: mando solo il testo */
      }
    }
    await ctx.reply(caption, HTML);
  }, '/nowplaying'));

  bot.command('storia', guard(), safe(async (ctx) => {
    const raw = String(ctx.match || '').trim();
    const days = Math.min(7, Math.max(1, Number(raw) || 1));
    const start = new Date(Date.now() - days * 86_400_000).toISOString();
    const items = await api.history(undefined, start);
    if (!Array.isArray(items) || items.length === 0) {
      await ctx.reply(`📭 Nessun brano negli ultimi ${days} giorno/i.`, HTML);
      return;
    }
    const rows = [...items]
      .sort((a, b) => Number(b.played_at || 0) - Number(a.played_at || 0))
      .slice(0, 15);
    const lines = [bold(`📜 Storico brani — ultimi ${days} giorno/i`), ''];
    for (const item of rows) {
      lines.push(`🕐 ${timestamp(item.played_at)} · ${esc(songLabel(item.song || item))}`);
    }
    for (const part of chunk(lines.join('\n'))) await ctx.reply(part, HTML);
  }, '/storia'));

  bot.command('stations', guard(), safe(async (ctx) => {
    const stations = await api.stations();
    if (!Array.isArray(stations) || !stations.length) {
      await ctx.reply('📭 Nessuna stazione trovata.', HTML);
      return;
    }
    const active = String(getState().api.station || '');
    const lines = [bold('📻 Stazioni'), ''];
    for (const s of stations) {
      const mark = String(s.id) === active || s.shortcode === active ? '⭐ ' : '';
      lines.push(`${mark}${bold(s.name || '—')} · ID ${code(s.id)} · ${esc(s.shortcode || '')}`);
      lines.push(`   ${esc(s.frontend || '?')}/${esc(s.backend || '?')} · ${Number(s.mounts?.[0]?.listeners?.total || 0)} ascoltatori`);
      if (s.listen_url) lines.push(`   ${link(s.listen_url, '▶️ Ascolta')}`);
    }
    for (const part of chunk(lines.join('\n'))) await ctx.reply(part, HTML);
  }, '/stations'));

  bot.command('playlists', guard(), safe(async (ctx) => {
    const arg = String(ctx.match || '').trim();
    if (/^\d+$/.test(arg)) {
      const p = await api.playlist(undefined, arg);
      const lines = [
        bold(`📁 Playlist #${p.id} — ${p.name || '—'}`),
        '',
        `Tipo: ${esc(p.type || '—')}`,
        `Sorgente: ${esc(p.source || '—')}`,
        `Ordine: ${esc(p.order || '—')}`,
        `Attiva: ${p.is_enabled ? '✅' : '❌'}`,
        `Peso: ${esc(p.weight ?? '—')}`,
        p.description ? `Descrizione: ${esc(trim(p.description, 400))}` : '',
      ].filter(Boolean);
      await ctx.reply(lines.join('\n'), HTML);
      return;
    }

    const lists = await api.playlists();
    if (!Array.isArray(lists) || !lists.length) {
      await ctx.reply('📭 Nessuna playlist presente.', HTML);
      return;
    }
    const filtered = arg
      ? lists.filter((p) => String(p.name || '').toLowerCase().includes(arg.toLowerCase()))
      : lists;
    if (!filtered.length) {
      await ctx.reply(`🔍 Nessuna playlist corrisponde a ${esc(arg)}.`, HTML);
      return;
    }
    const lines = [bold(`📁 Playlist create (${filtered.length})`), ''];
    for (const p of filtered) {
      lines.push(
        `• ${code(p.id)} ${bold(p.name || '—')} ${p.is_enabled ? '✅' : '❌'}`,
        `   ${esc(p.type || '—')}/${esc(p.source || '—')}/${esc(p.order || '—')} · peso ${esc(p.weight ?? '—')}`,
      );
    }
    lines.push('', `Dettagli: ${code('/playlists <id>')}`);
    for (const part of chunk(lines.join('\n'))) await ctx.reply(part, HTML);
  }, '/playlists'));

  bot.command('schedule', guard(), safe(async (ctx) => {
    const lines = [bold('🗓️ Scheduler playlist'), ''];
    let events = [];
    try {
      events = await api.playlistSchedule();
    } catch (err) {
      lines.push(`⚠️ Eventi scheduler non disponibili: ${esc(trim(err.message, 160))}`, '');
    }
    if (Array.isArray(events) && events.length) {
      for (const e of events.slice(0, 20)) {
        lines.push(
          `• ${bold(e.title || 'Evento')} [${esc(e.type || '—')}]`,
          `   ${timestamp(e.start)} → ${timestamp(e.end)}`,
        );
      }
    } else if (!lines.some((l) => l.startsWith('⚠️'))) {
      lines.push('Nessun evento programmato.');
    }
    lines.push('', 'ℹ️ L’API di AzuraCast permette solo la <b>lettura</b> dello scheduler: la creazione di eventi va fatta dalla web UI.');

    try {
      const upcoming = await api.publicSchedule(undefined, 5);
      if (Array.isArray(upcoming) && upcoming.length) {
        lines.push('', bold('Prossimi eventi pubblici'));
        for (const e of upcoming.slice(0, 5)) {
          lines.push(`• ${timestamp(e.start)} · ${esc(e.title || e.name || e.description || 'Evento')}${e.is_now ? ' (in corso)' : ''}`);
        }
      }
    } catch {
      /* sezione opzionale */
    }
    for (const part of chunk(lines.join('\n'))) await ctx.reply(part, HTML);
  }, '/schedule'));

  bot.command('log', guard(), safe(async (ctx) => {
    const args = String(ctx.match || '').trim().split(/\s+/).filter(Boolean);
    const key = args[0];
    if (!key) {
      const logs = await api.logs();
      if (!Array.isArray(logs) || !logs.length) {
        await ctx.reply('📭 Nessun log disponibile.', HTML);
        return;
      }
      const lines = [bold('📄 LOG AzuraCast'), ''];
      for (const l of logs) lines.push(`• ${code(l.key)} — ${esc(l.name || l.path || '')}`);
      lines.push('', `Leggi un log: ${code('/log <chiave> [righe]')}`);
      for (const part of chunk(lines.join('\n'))) await ctx.reply(part, HTML);
      return;
    }

    const wanted = Math.min(100, Math.max(1, Number(args[1]) || 25));
    const data = await api.log(undefined, key);
    const content = String(data?.contents || '');
    const all = content.split(/\r?\n/);
    const tail = all.slice(-wanted).join('\n').trim() || '(vuoto)';
    const header = `${bold(`📄 LOG ${key}`)} · ultime ${wanted} righe\n\n`;
    for (const part of chunk(tail, 3400)) {
      await ctx.reply(`${header}<pre>${esc(part)}</pre>`, HTML);
    }
  }, '/log'));
}
