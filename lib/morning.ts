import { createDraft, getSettings, seenUrls, type Template } from './db';
import { searchNews, writeFromNews, type FoundEvent } from './ai';
import { selectPosts } from './telegram';
import { searchWindow } from './search-period';
import { collectFeeds, collectTelegram } from './feed-store';
import { editorialRank } from './editorial';
import { groupEvents } from './events';
import { previousNews, sql } from './db';
import { recordSearch } from './analytics';
import { localPosts, rssEvents } from './ai-routing';
import { writer } from './writer';
import { morningLimit } from './automation';

export function enabledTemplates(auto: Record<Template, boolean>): Template[] {
  return (Object.keys(auto) as Template[]).filter((k) => auto[k]);
}

export async function draftFromEvent(ev: FoundEvent, author: string | null, origin: string, settings?:Awaited<ReturnType<typeof getSettings>>) {
  const s = settings ?? await getSettings();
  const allowWeb = origin !== 'morning' || process.env.MORNING_SEARCH !== 'rss';
  const w = await writeFromNews(ev, s, enabledTemplates(s.autoTemplates), allowWeb);
  // Resolve against the current database, ignoring any client-supplied previousId.
  const match=origin==='search' ? groupEvents([ev],await previousNews(),new Map())[0] : undefined;
  return createDraft({
    kind: 'news',
    status: origin==='morning' && s.morningReview===true ? 'review' : 'draft',
    author,
    origin,
    title: ev.title,
    sources: ev.sources,
    headline: w.headline || ev.title,
    tag: w.tag,
    template: w.template,
    text: w.text,
    fields: { ...w.fields, number: w.fields.number || ev.numbers[0]?.value },
  },match);
}

// Finds news on the saved topics and turns the best few into drafts.
export async function morningDigest() {
  const s = await getSettings();
  const limit=morningLimit(s.morningLimit);
  if (!limit) return {created:0,failed:0,warnings:0,paused:true};
  const [seen, history] = await Promise.all([seenUrls(), previousNews()]);
  const range = searchWindow(24);
  const rssOnly = process.env.MORNING_SEARCH === 'rss';
  if (rssOnly && !s.feeds.length) throw new Error('Для ранкової добірки виберіть RSS-джерела');
  const [telegram, { articles, links, failed }] = await Promise.all([
    !rssOnly && s.channels.length ? collectTelegram(s.channels, range) : null,
    collectFeeds(s.feeds, range, s.topics.join('; '), seen, s.feedTrust, history),
  ]);
  if (failed.length) console.warn('RSS unavailable', failed);
  if (telegram?.warnings.length) console.warn('Telegram', telegram.warnings);
  const archiveOnly=rssOnly || writer()!=='claude';
  const found = archiveOnly ? (await rssEvents(articles,s.topics.join('; '),links)).hits : await searchNews({
    articles,
    topic: s.topics.join('; '),
    range,
    region: 'Вся Україна, з пріоритетом Львова і Львівщини',
    lvivFirst: true,
    web: true,
    official: true,
    telegram: telegram ? selectPosts(telegram.posts, s.topics.join('; '), [...seen.keys()]) : null,
    exclude: [...seen.keys()],
    settings: s,
  });
  if (archiveOnly && telegram) found.push(...localPosts(selectPosts(telegram.posts,s.topics.join('; '),[...seen.keys()]),s.topics.join('; ')));
  const grouped = groupEvents(archiveOnly ? found : found.map(e => ({...e,
    sources:e.sources.flatMap(source => links.get(source.url) ?? [source]),
  })), history, seen);
  await recordSearch(sql(),'morning',grouped);
  const fresh = editorialRank(grouped, s, range.until, true)
    .filter(e => !e.seen && !e.previousId && !e.review).slice(0, limit);
  const made = await Promise.allSettled(fresh.map((e) => draftFromEvent(e, 'Ранкова добірка', 'morning',s)));
  const created=made.filter(m=>m.status==='fulfilled').length;
  return {created,failed:made.length-created,warnings:failed.length+(telegram?.warnings.length ?? 0),paused:false};
}
