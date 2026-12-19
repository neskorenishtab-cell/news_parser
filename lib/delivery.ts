import type { Draft, Status, sql } from './db';
type Query=ReturnType<typeof sql>;
export type Delivery={
  delivery:'ready'|'sending'|'retry'|'failed'|'check';
  delivery_key:string|null;
  delivery_at:string|null;
  attempts:number;
  photo_id:number|null;
};

export async function ensureDelivery(q:Query) {
  await q`ALTER TABLE drafts
    ADD COLUMN IF NOT EXISTS delivery text NOT NULL DEFAULT 'ready',
    ADD COLUMN IF NOT EXISTS delivery_key text,
    ADD COLUMN IF NOT EXISTS delivery_at timestamptz,
    ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS photo_id bigint`;
  await q`CREATE INDEX IF NOT EXISTS delivery_due ON drafts(scheduled_at,id) WHERE status='scheduled'`;
}

export async function duePosts(q:Query) {
  return await q`SELECT id,revision FROM drafts WHERE status='scheduled' AND scheduled_at<=now()
    AND (delivery='ready' OR (delivery='retry' AND delivery_at<=now()))
    ORDER BY scheduled_at,id LIMIT 20` as {id:number;revision:number}[];
}

export async function queueHealth(q:Query) {
  const [row]=await q`SELECT
    count(*) FILTER (WHERE status='scheduled' AND scheduled_at<=now()
      AND (delivery='ready' OR (delivery='retry' AND delivery_at<=now())))::int AS due,
    count(*) FILTER (WHERE delivery='retry' AND delivery_at>now())::int AS waiting,
    count(*) FILTER (WHERE delivery IN ('failed','check') OR (delivery='sending' AND delivery_at<=now()))::int AS attention
    FROM drafts WHERE status<>'published'` as {due:number;waiting:number;attention:number}[];
  return row;
}

export async function claim(q:Query,id:number,revision:number,from:Status,automatic:boolean) {
  const key=crypto.randomUUID();
  const [row]=await q`UPDATE drafts SET delivery='sending',delivery_key=${key},
    delivery_at=now()+interval '6 minutes',attempts=attempts+1,note=NULL
    WHERE id=${id} AND revision=${revision} AND status=${from} AND status<>'published'
      AND tg_message_id IS NULL
      AND (delivery='ready' OR (delivery='retry' AND delivery_at<=now())
        OR (delivery='failed' AND NOT ${automatic}::boolean))
      AND (NOT ${automatic}::boolean OR (status='scheduled' AND scheduled_at<=now()))
    RETURNING *` as Draft[];
  return row;
}

export async function recordPhoto(q:Query,d:Draft,photo:number) {
  const rows=await q`UPDATE drafts SET photo_id=${photo} WHERE id=${d.id} AND delivery_key=${d.delivery_key}
    AND delivery='sending' RETURNING id` as unknown[];
  if (!rows.length) throw new Error('Публікація вже не активна');
}

export async function stopDelivery(q:Query,d:Draft,reason:string,uncertain:boolean,retrySeconds?:number) {
  const retry=!uncertain && d.status==='scheduled' && d.attempts<3 && retrySeconds!==undefined;
  const state=uncertain?'check':retry?'retry':'failed';
  const delay=Math.max(60*d.attempts,retrySeconds ?? 0);
  await q`UPDATE drafts SET delivery=${state},note=${reason},
    delivery_at=CASE WHEN ${retry} THEN now()+${delay}::int*interval '1 second' ELSE NULL END
    WHERE id=${d.id} AND delivery_key=${d.delivery_key} AND delivery='sending'`;
  return state;
}

export async function finishDelivery(q:Query,id:number,key:string,messageId:number,manual=false) {
  if (!Number.isSafeInteger(messageId) || messageId<=0) throw new Error('Перевірте номер повідомлення');
  const [row]=await q`WITH sent AS (
    UPDATE drafts SET status='published',published_at=now(),updated_at=now(),tg_message_id=${messageId},
      delivery='ready',delivery_at=NULL,delivery_key=NULL,note=NULL
    WHERE id=${id} AND delivery_key=${key} AND (delivery=${manual?'check':'sending'}
      OR (${manual}::boolean AND delivery='failed' AND photo_id IS NOT NULL))
    RETURNING published_at,sources
  ), used AS (
    INSERT INTO seen(url,reason) SELECT DISTINCT src->>'url','used' FROM sent,
      jsonb_array_elements(sources) src WHERE src->>'url'<>''
    ON CONFLICT(url) DO UPDATE SET reason='used',at=now()
  ) SELECT published_at FROM sent` as {published_at:string}[];
  if (!row) throw new Error('Стан доставки змінився. Оновіть сторінку.');
  return new Date(row.published_at).toISOString();
}

export async function expireDelivery(q:Query) {
  await q`UPDATE drafts SET delivery='check',delivery_at=NULL,note='Немає підтвердження доставки. Перевірте канал.'
    WHERE delivery='sending' AND delivery_at<=now()`;
}

export async function confirmMissing(q:Query,id:number,key:string,photoId?:number) {
  if (photoId!==undefined && (!Number.isSafeInteger(photoId) || photoId<=0))
    throw new Error('Перевірте номер фото');
  const rows=await q`UPDATE drafts SET delivery='failed',attempts=0,delivery_key=${crypto.randomUUID()},
    photo_id=coalesce(photo_id,${photoId ?? null}::bigint),
    note='Повторну відправку дозволено вручну.'
    WHERE id=${id} AND delivery='check' AND delivery_key=${key} RETURNING id` as unknown[];
  if (!rows.length) throw new Error('Стан доставки змінився. Оновіть сторінку.');
}

export async function schedule(q:Query,id:number,revision:number,from:Status,iso:string) {
  const rows=await q`UPDATE drafts SET status='scheduled',scheduled_at=${iso},updated_at=now(),
    delivery='ready',delivery_key=NULL,delivery_at=NULL,attempts=0,note=NULL
    WHERE id=${id} AND revision=${revision} AND status=${from} AND status<>'published'
      AND delivery IN ('ready','failed','retry') AND photo_id IS NULL AND ${iso}::timestamptz>now()
    RETURNING id` as unknown[];
  if (!rows.length) throw new Error('Перевірте час, версію та стан доставки.');
}
