import type { sql } from './db';

type Query = ReturnType<typeof sql>;
export type FeedSource = { key:string; name:string; category:string; kind:'rss'|'telegram' };
export type FeedFilter = {
  tab:'all'|'saved'|'hidden'; query:string; source:string; category:string; hours:number;
};
export type Cursor = { published:string; url:string };
export type FeedItem = Cursor & { origin:string; title:string; summary:string; saved:boolean; hidden:boolean; last_version:string|null };
export type Mark = 'save'|'unsave'|'hide'|'show';
export const pageSize = 20;

export async function ensureMarks(q:Query) {
  await q`CREATE TABLE IF NOT EXISTS feed_marks (
    url text PRIMARY KEY, saved boolean NOT NULL DEFAULT false, hidden boolean NOT NULL DEFAULT false
  )`;
}

export async function readFeed(q:Query,sources:FeedSource[],filter:FeedFilter,cursor:Cursor|null,now=Date.now()) {
  if (!['all','saved','hidden'].includes(filter.tab) || ![0,1,6,24,72,168,720].includes(filter.hours) ||
      typeof filter.query!=='string' || filter.query.length>160) throw new Error('Перевірте фільтри стрічки');
  const active = sources.filter(s=>(!filter.source || s.key===filter.source) &&
    (!filter.category || s.category===filter.category));
  const feeds=active.filter(s=>s.kind==='rss').map(s=>s.key);
  const channels=active.filter(s=>s.kind==='telegram').map(s=>s.key.slice(1));
  const since = filter.hours ? new Date(now-filter.hours*3600000).toISOString() : '1970-01-01';
  const until = new Date(now).toISOString();
  const term = filter.query.trim().toLowerCase();
  const rows = await q`WITH combined AS (
    SELECT feed AS origin,url,title,summary,published FROM feed_articles
    WHERE feed=ANY(${feeds}::text[]) AND published BETWEEN ${since}::timestamptz AND ${until}::timestamptz
    UNION ALL
    SELECT '@'||channel,url,left(split_part(body,chr(10),1),150),body,published FROM telegram_posts
    WHERE channel=ANY(${channels}::text[]) AND published BETWEEN ${since}::timestamptz AND ${until}::timestamptz
  ), unique_items AS (
    SELECT DISTINCT ON (url) * FROM combined ORDER BY url,published DESC,origin
  )
  SELECT a.*,coalesce(m.saved,false) AS saved,coalesce(m.hidden,false) AS hidden,
    (SELECT v.id::text FROM material_versions v WHERE v.url=a.url AND v.origin=a.origin
      ORDER BY v.id DESC LIMIT 1) AS last_version
  FROM unique_items a LEFT JOIN feed_marks m USING (url)
  WHERE CASE ${filter.tab}::text WHEN 'saved' THEN m.saved WHEN 'hidden' THEN m.hidden ELSE NOT coalesce(m.hidden,false) END
    AND (${term}='' OR strpos(lower(translate(a.title||' '||a.summary,
      'АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯ','абвгґдеєжзиіїйклмнопрстуфхцчшщьюя')),${term})>0)
    AND (${cursor?.published ?? null}::timestamptz IS NULL OR
      (a.published,a.url)<(${cursor?.published ?? null}::timestamptz,${cursor?.url ?? ''}::text))
  ORDER BY a.published DESC,a.url DESC LIMIT ${pageSize+1}` as FeedItem[];
  const items=rows.slice(0,pageSize).map(r=>({...r,published:new Date(r.published).toISOString()}));
  const last=items.at(-1);
  const next=last && rows.length>pageSize ? {published:last.published,url:last.url} : null;
  return {items,next,updated:new Date(now).toISOString()};
}

export async function markFeed(q:Query, urls:string[], action:Mark) {
  if (!Array.isArray(urls) || !urls.length || urls.length>pageSize ||
      urls.some(u=>typeof u!=='string' || u.length>1800) || !['save','unsave','hide','show'].includes(action))
    throw new Error('Некоректна дія зі стрічкою');
  const rows = await q`WITH targets AS (
      SELECT url FROM feed_articles WHERE url=ANY(${urls}::text[])
      UNION SELECT url FROM telegram_posts WHERE url=ANY(${urls}::text[])
    )
    INSERT INTO feed_marks(url,saved,hidden) SELECT url,${action==='save'},${action==='hide'} FROM targets
    ON CONFLICT(url) DO UPDATE SET
      saved=CASE WHEN ${action==='save'||action==='unsave'} THEN EXCLUDED.saved ELSE feed_marks.saved END,
      hidden=CASE WHEN ${action==='hide'||action==='show'} THEN EXCLUDED.hidden ELSE feed_marks.hidden END
    RETURNING url` as {url:string}[];
  return rows.length;
}
