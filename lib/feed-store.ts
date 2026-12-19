import { ensureSchema, sql } from './db';
import { archivedArticles, archivedPosts, storeArticles, storePosts, recordChecks } from './archive';
import { feeds } from './feed-catalog';
import { downloadBatch, shortlist } from './rss';
import type { SearchWindow } from './search-period';
import { channelHandle, fetchChannels } from './telegram';
import { channelKey } from './source-policy';
import { articleSnapshot, bundleArticles, isRevision, urlKey, type PreviousNews } from './events';
import type { Source } from './db';
import { articleSimilarity } from './embeddings';
import { writer } from './writer';

const clock = new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',hour:'2-digit',minute:'2-digit'});

export async function refreshFeeds(selected: string[]) {
  const active = feeds.filter(f => selected.includes(f.url));
  if (!active.length) return { active: [], failed: [], received: 0, changed: 0 };
  await ensureSchema();
  const results = await downloadBatch(active);
  const failed = active.filter((_, i) => results[i].failed).map(f => f.name);
  const articles = results.flatMap(r => r.articles);
  let changed = 0;
  for (let i = 0; i < articles.length; i += 250) {
    changed += await storeArticles(sql(), articles.slice(i, i + 250));
  }
  await recordChecks(sql(), results.map((r,i) => ({
    url: active[i].url, checked: r.checked, count: r.failed ? null : r.articles.length,
  })));
  return { active: active.map(f => f.url), failed, received: articles.length, changed };
}

export async function collectFeeds(selected: string[], range: SearchWindow, topic: string, seen: Map<string,string>, trust: Record<string, number>, history: PreviousNews[]) {
  const {active, failed} = await refreshFeeds(selected);
  const saved = active.length ? await archivedArticles(sql(), active, range) : [];
  const blocked = new Map([...seen].map(([url,reason])=>[urlKey(url),reason]));
  const prior = new Map<string,Source>();
  for (const h of history) for (const source of h.sources) {
    const key = urlKey(source.url);
    if (!prior.has(key)) prior.set(key,source);
  }
  const candidates = saved.filter(a=>{
    const key = urlKey(a.url);
    return !blocked.has(key) || (blocked.get(key)==='used' && isRevision(a,prior.get(key)));
  });
  const selectedArticles = shortlist(candidates, topic, [], trust);
  const groups = bundleArticles(selectedArticles, writer()==='manual' || process.env.VERCEL ? undefined : await articleSimilarity(selectedArticles));
  const articles = groups.map(group => group[0]);
  const links = new Map<string,Source[]>(groups.map(group => [group[0].url, group.map(a => ({
    type:'rss', name:feeds.find(f=>f.url===a.feed)?.name ?? 'RSS', url:a.url, feed:a.feed,
    publishedAt:a.published, time:clock.format(new Date(a.published)), ...articleSnapshot(a),
  }))]));
  return { articles, links, failed };
}

export async function refreshTelegram(channels: string[], range: SearchWindow) {
  if (!channels.length) return { received: 0, changed: 0, warnings: [] };
  await ensureSchema();
  const {posts, warnings, checks} = await fetchChannels(channels, range);
  const changed = await storePosts(sql(), posts);
  await recordChecks(sql(), checks.map(({handle, checked, count}) => ({url:channelKey(handle), checked, count})));
  return { received: posts.length, changed, warnings };
}

export async function collectTelegram(channels: string[], range: SearchWindow) {
  const {warnings} = await refreshTelegram(channels, range);
  const posts = await archivedPosts(sql(), channels.map(channelHandle), range);
  return { posts, warnings };
}
