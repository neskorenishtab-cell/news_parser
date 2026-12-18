import { inWindow, type SearchWindow } from './search-period';

export type TgPost = { channel: string; url: string; text: string; date: string };

function decode(s: string) {
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

export function channelHandle(raw: string) {
  return raw.trim().replace(/^https?:\/\/t\.me\/(s\/)?/i, '').replace(/^@/, '').replace(/\/.*$/, '');
}

// Reads the public web preview of a channel (t.me/s/<name>). Works only for public channels.
export async function fetchChannel(raw: string, range: SearchWindow): Promise<TgPost[]> {
  const handle = channelHandle(raw);
  if (!/^[A-Za-z0-9_]{4,64}$/.test(handle)) return [];
  try {
    const res = await fetch(`https://t.me/s/${handle}`, { headers: { 'user-agent': 'Mozilla/5.0 news-parser' }, cache: 'no-store' });
    if (!res.ok) return [];
    const html = await res.text();
    const posts: TgPost[] = [];
    const blocks = html.split('tgme_widget_message_wrap').slice(1);
    for (const b of blocks) {
      const post = b.match(/data-post="([^"]+)"/)?.[1];
      const time = b.match(/<time[^>]*datetime="([^"]+)"/)?.[1];
      const textHtml = b.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
      if (!post || !time || !textHtml) continue;
      if (!inWindow(time, range)) continue;
      posts.push({ channel: handle, url: `https://t.me/${post}`, text: decode(textHtml), date: new Date(time).toISOString() });
    }
    return posts;
  } catch {
    return [];
  }
}

export async function fetchChannels(list: string[], range: SearchWindow) {
  const all = await Promise.all(list.map((c) => fetchChannel(c, range)));
  return all.flat().sort((a, b) => b.date.localeCompare(a.date));
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// **bold** and __italic__ → Telegram HTML.
export function toTelegramHtml(text: string) {
  return escapeHtml(text)
    .replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>')
    .replace(/__([\s\S]+?)__/g, '<i>$1</i>');
}

export function plainLength(text: string) {
  return text.replace(/\*\*|__/g, '').length;
}

async function tg(method: string, body: FormData | Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN не налаштовано');
  const isForm = body instanceof FormData;
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    body: isForm ? body : JSON.stringify(body),
    headers: isForm ? undefined : { 'content-type': 'application/json' },
  });
  const json = (await res.json()) as { ok: boolean; result?: { message_id: number }; description?: string };
  if (!json.ok) throw new Error(`Telegram: ${json.description ?? res.status}`);
  return json.result!;
}

// Publishes the card with the post text. Telegram limits photo captions to 1024 characters,
// so a longer text goes out as a separate message right after the picture.
export async function publishToChannel(png: ArrayBuffer, text: string) {
  const chat = process.env.TELEGRAM_CHANNEL_ID;
  if (!chat) throw new Error('TELEGRAM_CHANNEL_ID не налаштовано');
  const html = toTelegramHtml(text);
  const form = new FormData();
  form.set('chat_id', chat);
  form.set('photo', new Blob([png], { type: 'image/png' }), 'post.png');
  const fits = plainLength(text) <= 1000;
  if (fits) {
    form.set('caption', html);
    form.set('parse_mode', 'HTML');
  }
  const photo = await tg('sendPhoto', form);
  if (fits) return photo.message_id;
  const msg = await tg('sendMessage', { chat_id: chat, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  return msg.message_id;
}
