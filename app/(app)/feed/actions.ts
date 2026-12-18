'use server';

import { getSettings, sql } from '@/lib/db';
import { storeArticles, storePosts } from '@/lib/archive';
import { feeds } from '@/lib/feed-catalog';
import { refreshFeeds, refreshTelegram } from '@/lib/feed-store';
import { channelHandle } from '@/lib/telegram';
import { ensureMarks, markFeed, readFeed, type FeedSource, type Cursor, type Mark, type FeedFilter } from '@/lib/news-feed';

let ready: Promise<void> | undefined;
async function archive() {
  const q = sql();
  ready ??= Promise.all([storeArticles(q, []), storePosts(q, []), ensureMarks(q)])
    .then(() => undefined).catch(error => { ready = undefined; throw error; });
  await ready;
  return q;
}

export async function loadFeed(filter: FeedFilter, cursor: Cursor | null) {
  const settings = await getSettings();
  const sources: FeedSource[] = feeds.filter(f => settings.feeds.includes(f.url))
    .map(f => ({key:f.url, name:f.name, category:f.category, kind:'rss'}));
  for (const handle of new Set(settings.channels.map(channelHandle).filter(Boolean))) {
    sources.push({key:'@'+handle, name:'@'+handle, category:'Telegram', kind:'telegram'});
  }
  return {...await readFeed(await archive(), sources, filter, cursor), sources};
}

export async function changeMarks(urls: string[], action: Mark) {
  return markFeed(await archive(), urls, action);
}

export async function collectNow() {
  const s = await getSettings();
  const until = Date.now();
  const [rss, tg] = await Promise.all([
    refreshFeeds(s.feeds), refreshTelegram(s.channels, {since:until-26*3600000, until})
  ]);
  return {changed:rss.changed+tg.changed, warnings:[...rss.failed, ...tg.warnings]};
}
