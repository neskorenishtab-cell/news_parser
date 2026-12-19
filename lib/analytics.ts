import type { sql } from './db';
import type { Totals } from './ai-meter';
import type { EventInfo } from './events';

type Query=ReturnType<typeof sql>;
export const periods=[1,7,30,90];
export type ModelRow=Totals & {model:string|null;task:string|null;measured:number};
type Daily={day:string;created:number;published:number;searches:number;found:number;empty:number;
  repeated:number;review:number;multi:number;calls:number;tokens:number};
type Origin={origin:string;articles:number;used:number;published:number};
type SearchItem=EventInfo & {sources:{url:string}[]};

export async function ensureSearchStats(q:Query) {
  await q`CREATE TABLE IF NOT EXISTS search_daily (
    day date NOT NULL, mode text NOT NULL, searches integer NOT NULL, found integer NOT NULL,
    empty integer NOT NULL, repeated integer NOT NULL, review integer NOT NULL, multi integer NOT NULL,
    PRIMARY KEY(day,mode))`;
}

// Store counters only. Analytics must not turn a successful search into an error.
export async function recordSearch(q:Query,mode:'manual'|'morning',items:SearchItem[]) {
  try {
    const repeated=items.filter(i=>i.seen || i.previousId).length;
    const review=items.filter(i=>i.review).length;
    const multi=items.filter(i=>i.sources.length>=2).length;
    await q`INSERT INTO search_daily AS d(day,mode,searches,found,empty,repeated,review,multi)
      VALUES ((now() AT TIME ZONE 'Europe/Kyiv')::date,${mode},1,${items.length},
        ${items.length?0:1},${repeated},${review},${multi})
      ON CONFLICT(day,mode) DO UPDATE SET searches=d.searches+1,found=d.found+excluded.found,
        empty=d.empty+excluded.empty,repeated=d.repeated+excluded.repeated,
        review=d.review+excluded.review,multi=d.multi+excluded.multi`;
  } catch { console.warn('Search counters unavailable'); }
}

export function estimate(row:ModelRow,rates:unknown) {
  if (!row.model || !rates || typeof rates!=='object' || row.calls>row.measured) return null;
  const key=row.provider+'/'+row.model;
  if (!Object.hasOwn(rates,key)) return null;
  const price=(rates as Record<string,unknown>)[key];
  if (!Array.isArray(price) || price.length<2 || (row.searches && price.length<3)
    || !price.every(n=>Number.isFinite(n) && n>=0)) return null;
  const value=(row.input*price[0]+row.output*price[1])/1000000+row.searches*(price[2]??0)/1000;
  return Number.isFinite(value)?value:null;
}

export async function analytics(q:Query,days:number,now=new Date()) {
  if (!periods.includes(days)) throw new Error('Невідомий період');
  const until=now.toISOString();
  const [range]=await q`WITH bounds AS (SELECT (${until}::timestamptz AT TIME ZONE 'Europe/Kyiv')::date AS last)
    SELECT last::text, (last-${days-1}::int)::text AS first,
      ((last-${days-1}::int)::timestamp AT TIME ZONE 'Europe/Kyiv') AS since FROM bounds` as {first:string;last:string;since:string}[];
  const {first,last}=range;
  const since=new Date(range.since).toISOString();
  const [daily,sources,models]=await Promise.all([
    q`WITH dates AS (SELECT ${first}::date+i AS day FROM generate_series(0,${days-1}::int) i),
      created AS (SELECT (created_at AT TIME ZONE 'Europe/Kyiv')::date AS day,count(*) AS n FROM drafts
        WHERE created_at BETWEEN ${since} AND ${until} GROUP BY 1),
      published AS (SELECT (published_at AT TIME ZONE 'Europe/Kyiv')::date AS day,count(*) AS n FROM drafts
        WHERE status='published' AND published_at BETWEEN ${since} AND ${until} GROUP BY 1),
      ai AS (SELECT day,sum(calls) AS calls,sum(input+output) AS tokens FROM ai_daily
        WHERE day BETWEEN ${first} AND ${last} GROUP BY day),
      searches AS (SELECT day,sum(searches) AS searches,sum(found) AS found,sum(empty) AS empty,
        sum(repeated) AS repeated,sum(review) AS review,sum(multi) AS multi FROM search_daily
        WHERE day BETWEEN ${first} AND ${last} GROUP BY day)
    SELECT d.day::text,coalesce(c.n,0)::int AS created,coalesce(p.n,0)::int AS published,
      coalesce(s.searches,0)::int AS searches,coalesce(s.found,0)::int AS found,coalesce(s.empty,0)::int AS empty,
      coalesce(s.repeated,0)::int AS repeated,coalesce(s.review,0)::int AS review,coalesce(s.multi,0)::int AS multi,
      coalesce(a.calls,0)::int AS calls,coalesce(a.tokens,0)::float8 AS tokens
    FROM dates d LEFT JOIN created c USING(day) LEFT JOIN published p USING(day)
      LEFT JOIN searches s USING(day) LEFT JOIN ai a USING(day) ORDER BY d.day`,
    q`WITH archive AS (
      SELECT feed AS origin,url FROM feed_articles WHERE published BETWEEN ${since} AND ${until}
      UNION ALL SELECT '@'||channel,url FROM telegram_posts WHERE published BETWEEN ${since} AND ${until}
    )
    SELECT a.origin,count(DISTINCT a.url)::int AS articles,count(DISTINCT ds.url)::int AS used,
      (count(DISTINCT a.url) FILTER (WHERE d.status='published'))::int AS published
    FROM archive a LEFT JOIN draft_sources ds ON ds.url=a.url LEFT JOIN drafts d ON d.id=ds.draft_id
    GROUP BY a.origin ORDER BY published DESC,used DESC,articles DESC,a.origin`,
    q`WITH details AS (
      SELECT provider,model,task,sum(calls) AS calls,sum(hits) AS hits,sum(errors) AS errors,
        sum(input) AS input,sum(output) AS output,sum(searches) AS searches,sum(measured) AS measured
      FROM ai_model_daily WHERE day BETWEEN ${first} AND ${last} GROUP BY provider,model,task
    ), combined AS (
      SELECT * FROM details UNION ALL
      SELECT provider,NULL,NULL,sum(calls),sum(hits),sum(errors),sum(input),sum(output),sum(searches),0
      FROM ai_daily WHERE day BETWEEN ${first} AND ${last} GROUP BY provider UNION ALL
      SELECT provider,NULL,NULL,-calls,-hits,-errors,-input,-output,-searches,0 FROM details
    )
    SELECT provider,model,task,sum(calls)::int AS calls,sum(hits)::int AS hits,sum(errors)::int AS errors,
      sum(input)::float8 AS input,sum(output)::float8 AS output,sum(searches)::int AS searches,sum(measured)::int AS measured
    FROM combined GROUP BY provider,model,task HAVING sum(calls)+sum(hits)>0
    ORDER BY sum(input+output) DESC,provider,model,task`,
  ]) as [Daily[],Origin[],ModelRow[]];
  return {first,last,daily,sources,models};
}
