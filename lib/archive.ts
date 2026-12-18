import type { sql } from './db';
import type { Article } from './rss';
import type { SearchWindow } from './search-period';
import type { TgPost } from './telegram';

type Query = ReturnType<typeof sql>;

export async function evidenceRows(q: Query, urls: string[]) {
  // Older projects may not have either archive yet.
  const [tables] = await q`SELECT to_regclass('feed_articles') IS NOT NULL AS rss,
    to_regclass('telegram_posts') IS NOT NULL AS tg` as {rss:boolean;tg:boolean}[];
  const articles = tables.rss ? await q`SELECT url, feed, title, summary FROM feed_articles
    WHERE url = ANY(${urls}::text[])` as Pick<Article,'url'|'feed'|'title'|'summary'>[] : [];
  const posts = tables.tg ? await q`SELECT url, channel, body AS text FROM telegram_posts
    WHERE url = ANY(${urls}::text[])` as Pick<TgPost,'url'|'channel'|'text'>[] : [];
  return {articles,posts};
}

export type FeedCheck = { url: string; checked: string; count: number | null };
export type FeedHealth = FeedCheck & { success: string | null };

async function ensureHealth(q: Query) {
  await q`CREATE TABLE IF NOT EXISTS feed_health (
    url text PRIMARY KEY, checked timestamptz NOT NULL, success timestamptz, count integer
  )`;
}

export async function recordChecks(q: Query, checks: FeedCheck[]) {
  if (!checks.length) return;
  await ensureHealth(q);
  await q`INSERT INTO feed_health (url, checked, success, count)
    SELECT url, checked, CASE WHEN count IS NOT NULL THEN checked END, count
    FROM jsonb_to_recordset(${JSON.stringify(checks)}::jsonb)
    AS checks(url text, checked timestamptz, count integer)
    ON CONFLICT (url) DO UPDATE SET
      checked = greatest(feed_health.checked, EXCLUDED.checked),
      success = greatest(feed_health.success, EXCLUDED.success),
      count = CASE WHEN EXCLUDED.checked >= feed_health.checked THEN EXCLUDED.count ELSE feed_health.count END`;
}

export async function feedHealth(q: Query): Promise<FeedHealth[]> {
  await ensureHealth(q);
  const rows = await q`SELECT url, checked, success, count FROM feed_health` as FeedHealth[];
  return rows.map(r => ({ ...r, checked: new Date(r.checked).toISOString(),
    success: r.success ? new Date(r.success).toISOString() : null }));
}

export async function storeArticles(q: Query, articles: Article[]) {
  await q`CREATE TABLE IF NOT EXISTS feed_articles (
    feed text NOT NULL, url text NOT NULL, title text NOT NULL, summary text NOT NULL,
    published timestamptz NOT NULL, PRIMARY KEY (feed, url)
  )`;
  await q`CREATE INDEX IF NOT EXISTS feed_articles_date ON feed_articles (published DESC)`;
  let changed = 0;
  if (articles.length) {
    const changes = await q`INSERT INTO feed_articles (feed, url, title, summary, published)
      SELECT feed, url, title, summary, published FROM jsonb_to_recordset(${JSON.stringify(articles)}::jsonb)
      AS items(feed text, url text, title text, summary text, published timestamptz)
      ON CONFLICT (feed, url) DO UPDATE SET title = EXCLUDED.title, summary = EXCLUDED.summary,
        published = EXCLUDED.published
      WHERE (feed_articles.title, feed_articles.summary, feed_articles.published)
        IS DISTINCT FROM (EXCLUDED.title, EXCLUDED.summary, EXCLUDED.published) RETURNING 1` as unknown[];
    changed = changes.length;
  }
  return changed;
}

export async function archivedArticles(q: Query, active: string[], range: SearchWindow) {
  const rows = await q`SELECT DISTINCT ON (url) feed, url, title, summary, published
    FROM feed_articles WHERE feed = ANY(${active}::text[])
      AND published BETWEEN ${new Date(range.since).toISOString()} AND ${new Date(range.until).toISOString()}
    ORDER BY url, published DESC` as Article[];
  const saved = rows.map(row => ({ ...row, published: new Date(row.published).toISOString() }));
  return saved;
}

export async function storePosts(q: Query, posts: TgPost[]) {
  await q`CREATE TABLE IF NOT EXISTS telegram_posts (
    url text PRIMARY KEY, channel text NOT NULL, body text NOT NULL, published timestamptz NOT NULL
  )`;
  await q`CREATE INDEX IF NOT EXISTS telegram_channel_time ON telegram_posts (channel, published DESC)`;
  let changed = 0;
  for (let i = 0; i < posts.length; i += 100) {
    const rows = await q`INSERT INTO telegram_posts (url, channel, body, published)
      SELECT url, channel, body, published FROM jsonb_to_recordset(${JSON.stringify(posts.slice(i, i + 100).map(p => ({
        url: p.url, channel: p.channel, body: p.text, published: p.date,
      })))}::jsonb) AS items(url text, channel text, body text, published timestamptz)
      ON CONFLICT (url) DO UPDATE SET body = EXCLUDED.body, published = EXCLUDED.published
      WHERE (telegram_posts.body, telegram_posts.published) IS DISTINCT FROM (EXCLUDED.body, EXCLUDED.published)
      RETURNING 1` as unknown[];
    changed += rows.length;
  }
  return changed;
}

export async function archivedPosts(q: Query, channels: string[], range: SearchWindow) {
  const rows = await q`SELECT channel, url, body AS text, published AS date FROM telegram_posts
    WHERE channel = ANY(${channels}::text[])
      AND published BETWEEN ${new Date(range.since).toISOString()} AND ${new Date(range.until).toISOString()}
    ORDER BY published DESC` as TgPost[];
  return rows.map(row => ({ ...row, date: new Date(row.date).toISOString() }));
}
