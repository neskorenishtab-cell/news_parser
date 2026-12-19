import { load } from 'cheerio';
import type { SearchWindow } from './search-period';

export type TgPost = { channel: string; url: string; text: string; date: string };
type History = { posts: TgPost[]; warnings: string[] };
const pageLimit = 8;

export function channelHandle(raw: string) {
  return raw.trim().replace(/^(?:https?:\/\/)?t\.me\/(?:s\/)?/i, '').replace(/^@/, '').split(/[/?#]/)[0].toLowerCase();
}

async function readPage(url: string, request: typeof fetch, signal: AbortSignal) {
  const res = await request(url, {
    redirect: 'manual', cache: 'no-store', signal,
    headers: { 'user-agent': 'Mozilla/5.0 news-parser' },
  });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    if (res.status === 429) throw new Error('Telegram обмежив частоту запитів');
    throw new Error('публічна сторінка недоступна (HTTP ' + res.status + ')');
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 3000000) {
      await reader.cancel();
      throw new Error('сторінка перевищує 3 МБ');
    }
    chunks.push(value);
  }
  return load(Buffer.concat(chunks).toString('utf8'));
}

export async function fetchChannel(raw: string, range: SearchWindow, request = fetch): Promise<History> {
  const handle = channelHandle(raw);
  const posts = new Map<string, TgPost>();
  const warnings: string[] = [];
  const warn = (reason: string) => warnings.push('@' + handle + ' — ' + reason);
  if (!/^[a-z0-9_]{4,64}$/.test(handle)) {
    warn('некоректна назва каналу');
    return {posts: [], warnings};
  }
  const signal = AbortSignal.timeout(15000);
  let before = 0;
  let invalidDate = false;
  for (let page = 0; page < pageLimit; page++) {
    try {
      const url = 'https://t.me/s/' + handle + (before ? '?before=' + before : '');
      const $ = await readPage(url, request, signal);
      let oldest = Infinity;
      let matched = 0;
      for (const node of $('.tgme_widget_message[data-post]').toArray()) {
        const block = $(node);
        const path = block.attr('data-post')!.toLowerCase();
        if (!path.startsWith(handle + '/') || !/^\d+$/.test(path.slice(handle.length + 1))) continue;
        matched++;
        const timestamp = block.find('.tgme_widget_message_date time').attr('datetime') ?? '';
        const ms = Date.parse(timestamp);
        if (!Number.isFinite(ms) || !/(?:Z|[+-]\d\d:\d\d)$/.test(timestamp)) {
          invalidDate = true;
          continue;
        }
        oldest = Math.min(ms, oldest);
        if (ms < range.since || ms > range.until) continue;
        const content = block.find('.tgme_widget_message_text').first();
        content.find('br').replaceWith('\n');
        const text = content.text().trim();
        if (text) posts.set(path, {channel: handle, url: 'https://t.me/' + path, text, date: new Date(ms).toISOString()});
      }
      if (!matched) {
        warn('не знайдено доступних публікацій');
        break;
      }
      if (oldest <= range.since) break;
      const cursor = $('[data-before]').first().attr('data-before');
      if (!cursor) break;
      const next = Number(cursor);
      if (!Number.isSafeInteger(next) || next <= 0 || (before && next >= before)) {
        warn('Telegram не повернув старішу сторінку');
        break;
      }
      before = next;
      if (page === pageLimit - 1) warn('досягнуто ліміту 8 сторінок');
    } catch (error) {
      const reason = signal.aborted ? 'час очікування вичерпано'
        : error instanceof Error && /^(Telegram |публічна |сторінка )/.test(error.message) ? error.message : 'помилка завантаження';
      warn(reason);
      break;
    }
  }
  if (invalidDate) warn('пропущено повідомлення без коректної дати');
  return {posts: [...posts.values()], warnings};
}

export async function fetchChannels(list: string[], range: SearchWindow, request = fetch) {
  const checks: {handle: string; checked: string; count: number | null}[] = [];
  const queue = [...new Set(list.map(channelHandle))].values();
  const posts: TgPost[] = [];
  const warnings: string[] = [];
  const deadline = Date.now() + 45000;
  async function worker() {
    for (const handle of queue) {
      if (Date.now() >= deadline) {
        warnings.push('@' + handle + ' — не перевірено через ліміт часу');
        continue;
      }
      const result = await fetchChannel(handle, range, request);
      checks.push({handle, checked: new Date().toISOString(), count: result.warnings.length ? null : result.posts.length});
      posts.push(...result.posts);
      warnings.push(...result.warnings);
    }
  }
  await Promise.all(Array.from({length: Math.min(3, list.length)}, worker));
  return {posts: posts.sort((a,b) => b.date.localeCompare(a.date)), warnings: warnings.sort(), checks};
}

// Rank locally before spending model tokens, including older pages in the selection.
export function selectPosts(posts: TgPost[], topic: string, excluded: string[], limit = 60) {
  const skip = new Set(excluded);
  const terms = [...new Set(topic.toLowerCase().match(/[\p{L}\d]{3,}/gu))].slice(0, 30);
  return posts.filter(p => !skip.has(p.url)).map(post => {
    const text = post.text.toLowerCase();
    const hits = terms.map(t => text.indexOf(t.length >= 6 ? t.slice(0,-2) : t)).filter(i => i >= 0);
    const start = hits.length ? Math.max(0, Math.min(...hits) - 140) : 0;
    return { post, score: hits.length, start };
  }).sort((a,b) => b.score - a.score || b.post.date.localeCompare(a.post.date))
    .slice(0, limit).map(({post, start}) => ({...post, text: post.text.slice(start, start + 500)}));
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

export class TelegramRejected extends Error {
  retryAfter?:number;
  constructor(message:string,retryAfter?:number) {
    super(message);
    this.retryAfter=retryAfter;
  }
}

async function tg(method: string, body: FormData | Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new TelegramRejected('TELEGRAM_BOT_TOKEN не налаштовано');
  const isForm = body instanceof FormData;
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    signal: AbortSignal.timeout(30000),
    redirect:'error',
    body: isForm ? body : JSON.stringify(body),
    headers: isForm ? undefined : { 'content-type': 'application/json' },
  });
  const json = (await res.json()) as { ok: boolean; result?: { message_id: number }; error_code?:number; parameters?:{retry_after?:number} };
  const code=json.error_code ?? res.status;
  if (json.ok===false && code>=400 && code<500) {
    const wait=json.parameters?.retry_after;
    throw new TelegramRejected('Telegram відхилив запит ('+code+').',
      code===429 ? (Number.isSafeInteger(wait) && wait!>0 ? wait : 60) : undefined);
  }
  if (json.ok!==true || !Number.isSafeInteger(json.result?.message_id) || json.result!.message_id<=0)
    throw new Error('Немає підтвердження Telegram');
  return json.result!;
}

// Publishes the card with the post text. Telegram limits photo captions to 1024 characters,
// so a longer text goes out as a separate message right after the picture.
export async function publishToChannel(png: ArrayBuffer|null, text: string, onPhoto:(id:number)=>Promise<void>) {
  const chat = process.env.TELEGRAM_CHANNEL_ID;
  if (!chat) throw new TelegramRejected('TELEGRAM_CHANNEL_ID не налаштовано');
  const html = toTelegramHtml(text);
  if (png) {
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
    await onPhoto(photo.message_id);
  }
  const msg = await tg('sendMessage', { chat_id: chat, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  return msg.message_id;
}
