import type { Draft, sql } from './db';

type Query = ReturnType<typeof sql>;
export type Content = Pick<Draft,'headline'|'tag'|'template'|'format'|'text'|'fields'|'photos'>;
export type Revision = {revision:number; saved_at:string; editor:string|null; content:Content};

export async function ensureVersions(q:Query) {
  await q`ALTER TABLE drafts ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0`;
  await q`CREATE TABLE IF NOT EXISTS draft_versions (
    draft_id integer REFERENCES drafts(id) ON DELETE CASCADE,
    revision integer NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
    editor text, content jsonb NOT NULL, PRIMARY KEY(draft_id,revision)
  )`;
}

export async function history(q:Query,id:number,before:number) {
  const rows = await q`SELECT revision,saved_at,editor,content FROM draft_versions
    WHERE draft_id=${id} AND revision<${before} ORDER BY revision DESC LIMIT 10` as Revision[];
  return rows.map(r=>({...r,saved_at:new Date(r.saved_at).toISOString()}));
}

export async function saveContent(q:Query,id:number,expected:number,patch:Partial<Content>,editor:string|null,draftsOnly=false) {
  if (!Number.isInteger(expected)) throw new Error('Оновіть сторінку редактора.');
  const valid = patch && Object.entries(patch).every(([key,value])=>{
    if (key==='template') return typeof value==='string' && /^[A-G]$/.test(value);
    if (key==='format') return ['wide','square','portrait','story'].includes(value as string);
    if (key==='photos') return Array.isArray(value) && value.every(v=>typeof v==='string');
    if (key==='fields') return value && typeof value==='object' && !Array.isArray(value) &&
      Object.values(value).every(v=>typeof v==='string' || v===undefined);
    return ['text','headline','tag'].includes(key) && typeof value==='string';
  });
  if (!valid) throw new Error('Некоректні дані чернетки. Перевірте поля картки.');
  const rows = await q`WITH prev AS (
    SELECT id,revision,jsonb_build_object('headline',headline,'tag',tag,'template',template,
      'format',format,'text',text,'fields',fields,'photos',photos) AS content
    FROM drafts WHERE id=${id} AND revision=${expected} AND status<>'published'
      AND (NOT ${draftsOnly}::boolean OR status='draft')
      AND delivery NOT IN ('sending','check') AND photo_id IS NULL FOR UPDATE
  ), next AS (
    SELECT *, content || ${JSON.stringify(patch)}::jsonb AS result FROM prev
  ), backup AS (
    INSERT INTO draft_versions (draft_id,revision,editor,content)
    SELECT id,revision,${editor},content FROM next WHERE result<>content RETURNING draft_id
  ), changed AS (
    UPDATE drafts d SET headline=n.result->>'headline', tag=n.result->>'tag',
      template=n.result->>'template',format=n.result->>'format',text=n.result->>'text',
      fields=n.result->'fields',photos=n.result->'photos',revision=d.revision+1,updated_at=now()
    FROM next n JOIN backup b ON n.id=b.draft_id WHERE d.id=n.id
    RETURNING d.revision,d.updated_at
  ) SELECT * FROM changed UNION ALL
    SELECT d.revision,d.updated_at FROM drafts d JOIN next n ON d.id=n.id WHERE n.content=n.result` as {revision:number;updated_at:string}[];
  if (!rows.length) throw new Error('Чернетку змінено в іншій вкладці, опубліковано або видалено. Скопіюйте свої правки перед оновленням сторінки.');
  return {revision:rows[0].revision,updated_at:new Date(rows[0].updated_at).toISOString()};
}
