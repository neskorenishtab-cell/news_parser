import { sql } from './db';
import { archivedArticles, archivedPosts, storeArticles, storePosts } from './archive';
import { feeds } from './feed-catalog';
import { downloadFeed, shortlist } from './rss';
import type { SearchWindow } from './search-period';
import { channelHandle, fetchChannels } from './telegram';

export async function refreshFeeds(selected: string[]) {
  const active = feeds.filter(f => selected.includes(f.url));
  if (!active.length) return { active: [], failed: [], received: 0, changed: 0 };
  const results = await Promise.allSettled(active.map(downloadFeed));
  const failed = active.filter((_, i) => results[i].status === 'rejected').map(f => f.name);
  const articles = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  const changed = await storeArticles(sql(), articles);
  return { active: active.map(f => f.url), failed, received: articles.length, changed };
}

export async function collectFeeds(selected: string[], range: SearchWindow, topic: string, exclude: string[]) {
  const {active, failed} = await refreshFeeds(selected);
  const saved = active.length ? await archivedArticles(sql(), active, range) : [];
  return { articles: shortlist(saved, topic, exclude), failed };
}

export async function refreshTelegram(channels: string[], range: SearchWindow) {
  if (!channels.length) return { received: 0, changed: 0, warnings: [] };
  const {posts, warnings} = await fetchChannels(channels, range);
  const changed = await storePosts(sql(), posts);
  return { received: posts.length, changed, warnings };
}

export async function collectTelegram(channels: string[], range: SearchWindow) {
  const {warnings} = await refreshTelegram(channels, range);
  const posts = await archivedPosts(sql(), channels.map(channelHandle), range);
  return { posts, warnings };
}
