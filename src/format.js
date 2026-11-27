export function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escAttr(value) {
  return esc(value).replace(/"/g, '&quot;');
}

export function bold(value) {
  return `<b>${esc(value)}</b>`;
}

export function code(value) {
  return `<code>${esc(value)}</code>`;
}

export function link(href, label) {
  return `<a href="${escAttr(href)}">${esc(label)}</a>`;
}

export function duration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

const dateFormatter = new Intl.DateTimeFormat('it-IT', {
  timeZone: process.env.TZ || 'Europe/Rome',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

export function timestamp(value) {
  if (value === null || value === undefined || value === '') return '—';
  let ms;
  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) {
    ms = Date.parse(value);
  } else {
    const num = Number(value);
    ms = num * (num < 1e12 ? 1000 : 1);
  }
  if (!Number.isFinite(ms)) return '—';
  return dateFormatter.format(new Date(ms));
}

export function trim(value, max = 300) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function chunk(text, max = 3900) {
  const out = [];
  let rest = String(text);
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max / 2) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, '');
  }
  if (rest) out.push(rest);
  return out;
}

export function songLabel(song) {
  if (!song) return '—';
  if (song.text) return song.text;
  if (song.artist && song.title) return `${song.artist} - ${song.title}`;
  return song.title || song.artist || '—';
}
