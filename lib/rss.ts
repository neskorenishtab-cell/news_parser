import Parser from 'rss-parser';

export type Feed = { name: string; url: string };
export type Article = { feed: string; url: string; title: string; summary: string; published: string };

function clean(value: unknown) {
  return typeof value === 'string' ? value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

export async function parseFeed(xml: string, feed: Feed, now = Date.now()) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Заборонені XML-декларації');
  const data = await new Parser().parseString(xml);
  const items = new Map<string, Article>();
  for (const item of data.items) {
    const title = clean(item.title).slice(0, 400);
    if (!title || !item.isoDate || Date.parse(item.isoDate) > now || !item.link || !URL.canParse(item.link)) continue;
    const link = new URL(item.link);
    if (!/^https?:$/.test(link.protocol) || link.username || link.password) continue;
    link.hash = '';
    for (const key of [...link.searchParams.keys()]) {
      if (/^(utm_.*|fbclid|gclid)$/i.test(key)) link.searchParams.delete(key);
    }
    const url = link.href;
    if (Buffer.byteLength(url) > 1800 || items.has(url)) continue;
    items.set(url, { feed: feed.url, url, title, summary: clean(item.contentSnippet || item.summary).slice(0, 1200), published: item.isoDate });
  }
  if (data.items.length && !items.size) throw new Error('Немає записів з коректними датами та посиланнями');
  return [...items.values()];
}

export async function downloadFeed(feed: Feed) {
  const response = await fetch(feed.url, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok || !response.body) throw new Error('HTTP ' + response.status);
  const reader = response.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 2_000_000) {
      await reader.cancel();
      throw new Error('Стрічка перевищує 2 МБ');
    }
    chunks.push(value);
  }
  return parseFeed(Buffer.concat(chunks).toString('utf8'), feed);
}

export async function downloadBatch(active: Feed[], download = downloadFeed) {
  const queue = active.entries();
  const results: {articles: Article[]; checked: string; failed: boolean}[] = [];
  async function worker() {
    for (const [index, feed] of queue) {
      try {
        const articles = await download(feed);
        results[index] = { articles, checked: new Date().toISOString(), failed: false };
      } catch {
        results[index] = { articles: [], checked: new Date().toISOString(), failed: true };
      }
    }
  }
  await Promise.all(Array.from({length: Math.min(6, active.length)}, worker));
  return results;
}

export function shortlist(articles: Article[], topic: string, exclude: string[], trust: Record<string, number> = {}) {
  const used = new Set(exclude);
  const words = [...new Set(topic.toLowerCase().match(/[\p{L}\d]{3,}/gu))].slice(0, 30);
  return articles.filter(a => !used.has(a.url)).map(a => {
    const text = (a.title + ' ' + a.summary).toLowerCase();
    return { a, rank: words.filter(w => text.includes(w.length >= 6 ? w.slice(0, -2) : w)).length };
  }).sort((x, y) => y.rank - x.rank || (trust[y.a.feed] ?? 50) - (trust[x.a.feed] ?? 50) || y.a.published.localeCompare(x.a.published))
    .slice(0, 30).map(({ a }) => ({ ...a, summary: a.summary.slice(0, 350) }));
}
