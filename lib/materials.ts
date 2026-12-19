import type { sql, Status } from './db';

type Query=ReturnType<typeof sql>;
type Related = {id:number;title:string;status:Status;created_at:string;reason:string};
type Version = {id:string;title:string;body:string;published:string;replaced_at:string};

export async function materialHistory(q:Query,origin:string,url:string) {
  const rows=await q`SELECT id::text,title,body,published,replaced_at FROM material_versions v
    WHERE origin=${origin} AND url=${url} ORDER BY v.id DESC LIMIT 10` as Version[];
  return rows.map(row=>({...row,published:new Date(row.published).toISOString(),
    replaced_at:new Date(row.replaced_at).toISOString()}));
}

export async function relatedDrafts(q:Query,id:number) {
  const rows=await q`WITH current_draft AS (
    SELECT id,previous_draft_id,relation_note FROM drafts WHERE id=${id}
  ), candidates AS (
    SELECT previous_draft_id AS id FROM current_draft
    UNION SELECT id FROM drafts WHERE previous_draft_id=${id}
    UNION SELECT other.draft_id FROM draft_sources own JOIN draft_sources other USING(url)
      WHERE own.draft_id=${id}
  )
  SELECT d.id,coalesce(nullif(d.headline,''),d.title) AS title,d.status,d.created_at,
    CASE WHEN d.id=c.previous_draft_id THEN coalesce(c.relation_note,'Попередня новина')
         WHEN d.previous_draft_id=c.id THEN coalesce(d.relation_note,'Наступна новина')
         ELSE 'Спільне посилання на джерело' END AS reason
    FROM current_draft c CROSS JOIN candidates a JOIN drafts d ON d.id=a.id
    WHERE d.id<>c.id
    ORDER BY (d.id IS NOT DISTINCT FROM c.previous_draft_id) DESC,d.created_at DESC,d.id DESC LIMIT 12` as Related[];
  return rows.map(row=>({...row,created_at:new Date(row.created_at).toISOString()}));
}
