import { createDraft, getSettings, seenUrls, type Template } from './db';
import { searchNews, writeFromNews, type FoundEvent } from './ai';
import { selectPosts } from './telegram';
import { searchWindow } from './search-period';
import { collectFeeds, collectTelegram } from './feed-store';
import { editorialRank } from './editorial';
import { groupEvents } from './events';
import { previousNews } from './db';

export function enabledTemplates(auto: Record<Template, boolean>): Template[] {
  return (Object.keys(auto) as Template[]).filter((k) => auto[k]);
}

export async function draftFromEvent(ev: FoundEvent, author: string | null, origin: string) {
  const s = await getSettings();
  const w = await writeFromNews(ev, s, enabledTemplates(s.autoTemplates));
  return createDraft({
    kind: 'news',
    status: 'draft',
    author,
    origin,
    title: ev.title,
    sources: ev.sources,
    headline: w.headline || ev.title,
    tag: w.tag,
    template: w.template,
    text: w.text,
    fields: { ...w.fields, number: w.fields.number || ev.numbers[0]?.value },
  });
}

// Finds news on the saved topics and turns the best few into drafts.
export async function morningDigest(limit = 4) {
  const s = await getSettings();
  const [seen, history] = await Promise.all([seenUrls(), previousNews()]);
  const range = searchWindow(24);
  const [telegram, { articles, links, failed }] = await Promise.all([
    s.channels.length ? collectTelegram(s.channels, range) : null,
    collectFeeds(s.feeds, range, s.topics.join('; '), seen, s.feedTrust, history),
  ]);
  if (failed.length) console.warn('RSS unavailable', failed);
  if (telegram?.warnings.length) console.warn('Telegram', telegram.warnings);
  const found = await searchNews({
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
  const grouped = groupEvents(found.map(e => ({...e,
    sources:e.sources.flatMap(source => links.get(source.url) ?? [source]),
  })), history, seen);
  const fresh = editorialRank(grouped, s, range.until, true)
    .filter(e => !e.seen && !e.previousId && !e.review).slice(0, limit);
  const made = await Promise.allSettled(fresh.map((e) => draftFromEvent(e, 'Ранкова добірка', 'morning')));
  return made.filter((m) => m.status === 'fulfilled').length;
}
