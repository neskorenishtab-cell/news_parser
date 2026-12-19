'use server';

import { ensureSchema, getSettings, sql } from '@/lib/db';
import { materialHistory } from '@/lib/materials';
import { member } from '@/lib/access';
import { feeds } from '@/lib/feed-catalog';
import { refreshFeeds, refreshTelegram } from '@/lib/feed-store';
import { channelHandle } from '@/lib/telegram';
import { ensureMarks, markFeed, readFeed, type FeedSource, type Cursor, type Mark, type FeedFilter } from '@/lib/news-feed';

let ready: Promise<void> | undefined;
async function archive() {
  const q = sql();
  await ensureSchema();
  ready ??= ensureMarks(q).catch(error => { ready = undefined; throw error; });
  await ready;
  return q;
}

async function activeSources() {
  await member();
  const settings = await getSettings();
  const sources: FeedSource[] = feeds.filter(f => settings.feeds.includes(f.url))
    .map(f => ({key:f.url, name:f.name, category:f.category, kind:'rss'}));
  for (const handle of new Set(settings.channels.map(channelHandle).filter(Boolean))) {
    sources.push({key:'@'+handle, name:'@'+handle, category:'Telegram', kind:'telegram'});
  }
  return sources;
}

export async function loadFeed(filter: FeedFilter, cursor: Cursor | null) {
  const sources=await activeSources();
  return {...await readFeed(await archive(), sources, filter, cursor), sources};
}

export async function loadChanges(origin:string,url:string) {
  if (!(await activeSources()).some(s=>s.key===origin)) throw new Error('Джерело вимкнено');
  return materialHistory(sql(),origin,url);
}

export async function changeMarks(urls: string[], action: Mark) {
  await member();
  return markFeed(await archive(), urls, action);
}

export async function collectNow() {
  await member();
  const s = await getSettings();
  const until = Date.now();
  const [rss, tg] = await Promise.all([
    refreshFeeds(s.feeds), refreshTelegram(s.channels, {since:until-26*3600000, until})
  ]);
  return {changed:rss.changed+tg.changed, warnings:[...rss.failed, ...tg.warnings]};
}
