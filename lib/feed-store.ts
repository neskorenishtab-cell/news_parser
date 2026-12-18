import { sql } from './db';
import { feeds } from './feed-catalog';
import { downloadFeed, shortlist, type Article } from './rss';
import type { SearchWindow } from './search-period';

export async function collectFeeds(selected: string[], range: SearchWindow, topic: string, exclude: string[]) {
  // Never fetch a URL directly from settings or a client request.
  const active = feeds.filter(f => selected.includes(f.url));
  if (!active.length) return { articles: [], failed: [] };
  const results = await Promise.allSettled(active.map(downloadFeed));
  const failed = active.filter((_, i) => results[i].status === 'rejected').map(f => f.name);
  const articles = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  const q = sql();
  await q`CREATE TABLE IF NOT EXISTS feed_articles (
    feed text NOT NULL, url text NOT NULL, title text NOT NULL, summary text NOT NULL,
    published timestamptz NOT NULL, PRIMARY KEY (feed, url)
  )`;
  await q`CREATE INDEX IF NOT EXISTS feed_articles_date ON feed_articles (published DESC)`;
  if (articles.length) {
    await q`INSERT INTO feed_articles (feed, url, title, summary, published)
      SELECT feed, url, title, summary, published FROM jsonb_to_recordset(${JSON.stringify(articles)}::jsonb)
      AS items(feed text, url text, title text, summary text, published timestamptz)
      ON CONFLICT (feed, url) DO UPDATE SET title = EXCLUDED.title, summary = EXCLUDED.summary,
        published = EXCLUDED.published
      WHERE (feed_articles.title, feed_articles.summary, feed_articles.published)
        IS DISTINCT FROM (EXCLUDED.title, EXCLUDED.summary, EXCLUDED.published)`;
  }
  const rows = await q`SELECT DISTINCT ON (url) feed, url, title, summary, published
    FROM feed_articles WHERE feed = ANY(${active.map(f => f.url)}::text[])
      AND published BETWEEN ${new Date(range.since).toISOString()} AND ${new Date(range.until).toISOString()}
    ORDER BY url, published DESC` as Article[];
  const saved = rows.map(row => ({ ...row, published: new Date(row.published).toISOString() }));
  return { articles: shortlist(saved, topic, exclude), failed };
}
