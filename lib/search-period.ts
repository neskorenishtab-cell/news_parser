import type { Source } from './db';

export const periods = [
  { hours: 1, label: '1 година' },
  { hours: 6, label: '6 годин' },
  { hours: 24, label: '24 години' },
  { hours: 72, label: '3 дні' },
  { hours: 168, label: 'Тиждень' },
];

export function searchWindow(hours: number, until = Date.now()) {
  if (!periods.some((p) => p.hours === hours)) throw new Error('Невідомий період пошуку');
  return { since: until - hours * 3600000, until };
}

export type SearchWindow = ReturnType<typeof searchWindow>;

export function inWindow(timestamp: string, range: SearchWindow) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(timestamp)) return false;
  const time = Date.parse(timestamp);
  return time >= range.since && time <= range.until;
}

const kyivTime = new Intl.DateTimeFormat('uk-UA', {
  timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit',
});

export function filterSources(
  sources: Source[],
  posts: { url: string; date: string }[],
  options: { range: SearchWindow; web: boolean; official: boolean },
  articles: { url: string; published: string; name: string; feed?: string }[] = [],
): Source[] {
  if (!Array.isArray(sources)) return [];
  return sources.flatMap((source) => {
    if (typeof source?.url !== 'string' || !/^https?:\/\//i.test(source.url) || !URL.canParse(source.url)) return [];
    const host = new URL(source.url).hostname;
    let publishedAt = source.publishedAt;
    const article = articles.find(a => a.url === source.url);
    if (article) {
      publishedAt = article.published;
      source = { ...source, type: 'rss', name: article.name };
    } else if (source.type === 'telegram') {
      publishedAt = posts.find((post) => post.url === source.url)?.date;
    } else {
      if (/(^|\.)(t\.me|telegram\.me)$/i.test(host)) return [];
      if (!(source.type === 'media' && options.web || source.type === 'official' && options.official)) return [];
    }
    if (!publishedAt || !inWindow(publishedAt, options.range)) return [];
    const {feed: _untrusted, ...verified} = source;
    return [{ ...verified, ...(article?.feed ? {feed: article.feed} : {}), publishedAt, time: kyivTime.format(new Date(publishedAt)) }];
  });
}
