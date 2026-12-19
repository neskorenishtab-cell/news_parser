import { neon } from '@neondatabase/serverless';
import { defaults, type Weights } from './editorial';
import type { PreviousNews } from './events';
import { ensureVersions } from './versions';
import { ensureDelivery, type Delivery } from './delivery';
import { migrateMaterials } from './migrations';
import { ensureAudit } from './audit';
import { ensureSearchStats } from './analytics';
import { feeds as catalog } from './feed-catalog';

export type Status = 'draft' | 'review' | 'approved' | 'scheduled' | 'published';
export type Kind = 'news' | 'event' | 'digest' | 'greeting';
export type Template = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export type Format = 'wide' | 'square' | 'portrait' | 'story';

export type Source = { name: string; url: string; type?: 'media' | 'official' | 'telegram' | 'rss'; time?: string; publishedAt?: string; feed?: string; rssTitle?: string; rssNumbers?: string };

export type CardFields = {
  accent?: string;
  scale?: string;
  spacing?: string;
  subtitle?: string;
  quote?: string;
  author?: string;
  date?: string;
  weekday?: string;
  time?: string;
  place?: string;
  partner?: string;
  number?: string;
  label?: string;
};

export type Draft = Delivery & {
  id: number;
  revision: number;
  created_at: string;
  updated_at: string;
  kind: Kind;
  status: Status;
  author: string | null;
  origin: string | null;
  title: string;
  sources: Source[];
  headline: string;
  tag: string;
  template: Template;
  format: Format;
  text: string;
  fields: CardFields;
  photos: string[];
  scheduled_at: string | null;
  published_at: string | null;
  tg_message_id: number | null;
  note: string | null;
};

export type Settings = {
  style: string;
  samples: string;
  topics: string[];
  morningLimit: number;
  morningReview: boolean;
  channels: string[];
  feeds: string[];
  feedTrust: Record<string, number>;
  intervals: Record<string, number>;
  weights: Weights;
  trusted: string[];
  blocked: string[];
  footer: string;
  autoTemplates: Record<Template, boolean>;
};

export const DEFAULT_SETTINGS: Settings = {
  style: `Канал ГО «Захист Держави», Львів. Пишемо українською, від імені організації («ми»).
• Тон: теплий, громадянський, патріотичний, без пафосу і канцеляриту.
• Перший рядок — жирний лід (**так**), часто з одним емодзі на початку. 🇺🇦 — для загальнонаціональних новин.
• Обсяг 60–150 слів, короткі абзаци по 1–3 речення.
• Емодзі — як маркери, не прикраса: 🔸 для пунктів, 📍 місце, 🗓️ дата, ⏰ час. Не більше 3–5 на пост.
• Цитати — окремим абзацом у «лапках», з автором.
• Якщо новина стосується Львівщини — підкреслити це окремим рядком курсивом (__так__).
• Хештегів немає.
• В кінці — рядок «Джерело: <посилання>» для новин.
• Не вигадуй фактів, цифр і цитат, яких немає в джерелі.`,
  samples: '',
  topics: ['Ветерани і військові', 'Повернення полонених', 'Правовий захист', 'Молодь і патріотичне виховання', 'Львів — громада'],
  channels: [],
  feeds: [],
  feedTrust: {},
  morningLimit: 4,
  morningReview: false,
  intervals: {},
  weights: defaults,
  trusted: ['Суспільне', 'Укрінформ', 'Zaxid.net', 'Львівська ОВА'],
  blocked: ['анонімні Telegram-канали'],
  footer: 't.me/zakhyst_lviv',
  autoTemplates: { A: true, B: true, C: true, D: true, E: true, F: true, G: true },
};

let _sql: ReturnType<typeof neon> | null = null;
export function sql() {
  const local=(globalThis as typeof globalThis & {newsDemoQuery?:ReturnType<typeof neon>}).newsDemoQuery;
  if (local && !process.env.VERCEL) return local;
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL не налаштовано');
  if (!_sql) _sql = neon(process.env.DATABASE_URL);
  return _sql;
}

let ready: Promise<void> | null = null;
export function ensureSchema() {
  if (!ready) {
    const q = sql();
    ready = (async () => {
      await q`CREATE TABLE IF NOT EXISTS settings (id int PRIMARY KEY DEFAULT 1, data jsonb NOT NULL)`;
      await q`CREATE TABLE IF NOT EXISTS drafts (
        id serial PRIMARY KEY,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        kind text NOT NULL DEFAULT 'news',
        status text NOT NULL DEFAULT 'draft',
        author text,
        origin text,
        title text NOT NULL DEFAULT '',
        sources jsonb NOT NULL DEFAULT '[]',
        headline text NOT NULL DEFAULT '',
        tag text NOT NULL DEFAULT 'НОВИНИ',
        template text NOT NULL DEFAULT 'A',
        format text NOT NULL DEFAULT 'wide',
        text text NOT NULL DEFAULT '',
        fields jsonb NOT NULL DEFAULT '{}',
        photos jsonb NOT NULL DEFAULT '[]',
        scheduled_at timestamptz,
        published_at timestamptz,
        tg_message_id bigint,
        note text
      )`;
      await ensureVersions(q);
      await ensureDelivery(q);
      await migrateMaterials(q);
      await ensureAudit(q);
      await ensureSearchStats(q);
      await q`CREATE TABLE IF NOT EXISTS seen (url text PRIMARY KEY, reason text NOT NULL DEFAULT 'used', at timestamptz NOT NULL DEFAULT now())`;
      await q`CREATE TABLE IF NOT EXISTS custom_dates (id serial PRIMARY KEY, md text NOT NULL, name text NOT NULL)`;
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

type Row = Record<string, unknown>;
function toDraft(r: Row): Draft {
  return {
    ...(r as unknown as Draft),
    id: Number(r.id),
    delivery_at: r.delivery_at ? new Date(r.delivery_at as string).toISOString() : null,
    photo_id: r.photo_id==null ? null : Number(r.photo_id),
    tg_message_id: r.tg_message_id == null ? null : Number(r.tg_message_id),
    created_at: new Date(r.created_at as string).toISOString(),
    updated_at: new Date(r.updated_at as string).toISOString(),
    scheduled_at: r.scheduled_at ? new Date(r.scheduled_at as string).toISOString() : null,
    published_at: r.published_at ? new Date(r.published_at as string).toISOString() : null,
  };
}

export async function getSettings(): Promise<Settings> {
  await ensureSchema();
  const rows = (await sql()`SELECT data FROM settings WHERE id = 1`) as Row[];
  const demo='newsDemoQuery' in globalThis && !process.env.VERCEL;
  return { ...DEFAULT_SETTINGS, ...(demo?{feeds:catalog.slice(0,3).map(f=>f.url),morningLimit:0}:{}),
    ...((rows[0]?.data as Partial<Settings>) ?? {}) };
}

export async function saveSettings(s: Settings) {
  await ensureSchema();
  await sql()`INSERT INTO settings (id, data) VALUES (1, ${JSON.stringify(s)}::jsonb)
    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`;
}

export async function getDraft(id: number): Promise<Draft | null> {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM drafts WHERE id = ${id}`) as Row[];
  return rows[0] ? toDraft(rows[0]) : null;
}

export async function listDrafts(opts: { status?: Status[]; origin?: string; since?: string; limit?: number; attention?:boolean } = {}) {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM drafts
    WHERE (${opts.status ?? null}::text[] IS NULL OR status = ANY(${opts.status ?? null}::text[]))
      AND (NOT ${!!opts.attention}::boolean OR delivery IN ('failed','check') OR (delivery='sending' AND delivery_at<=now()))
      AND (${opts.origin ?? null}::text IS NULL OR origin = ${opts.origin ?? null})
      AND (${opts.since ?? null}::timestamptz IS NULL OR created_at >= ${opts.since ?? null}::timestamptz)
    ORDER BY CASE WHEN ${opts.status?.length===1 && opts.status[0]==='scheduled'} THEN scheduled_at END ASC,
      COALESCE(scheduled_at, published_at, updated_at) DESC
    LIMIT ${opts.limit ?? 200}`) as Row[];
  return rows.map(toDraft);
}

export async function draftsBetween(from: string, to: string) {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM drafts
    WHERE COALESCE(published_at, scheduled_at) >= ${from}::timestamptz
      AND COALESCE(published_at, scheduled_at) < ${to}::timestamptz
    ORDER BY COALESCE(published_at, scheduled_at)`) as Row[];
  return rows.map(toDraft);
}

export async function createDraft(d: Partial<Draft>,relation?:{previousId?:number;review?:string}): Promise<Draft> {
  await ensureSchema();
  const rows = (await sql()`INSERT INTO drafts
    (kind, status, author, origin, title, sources, headline, tag, template, format, text, fields, photos,
      previous_draft_id,relation_note)
    VALUES (${d.kind ?? 'news'}, ${d.status ?? 'draft'}, ${d.author ?? null}, ${d.origin ?? null}, ${d.title ?? ''},
      ${JSON.stringify(d.sources ?? [])}::jsonb, ${d.headline ?? ''}, ${d.tag ?? 'НОВИНИ'}, ${d.template ?? 'A'},
      ${d.format ?? 'wide'}, ${d.text ?? ''}, ${JSON.stringify(d.fields ?? {})}::jsonb, ${JSON.stringify(d.photos ?? [])}::jsonb,
      (SELECT id FROM drafts WHERE id=${relation?.previousId ?? null} AND kind='news' FOR KEY SHARE),
      ${relation?.review ?? null})
    RETURNING *`) as Row[];
  return toDraft(rows[0]);
}

export async function deleteDraft(id: number) {
  await ensureSchema();
  const rows=await sql()`DELETE FROM drafts WHERE id = ${id} AND delivery NOT IN ('sending','check')
    AND (photo_id IS NULL OR status='published') RETURNING id` as Row[];
  if (!rows.length) throw new Error('Перевірте стан доставки перед видаленням.');
}

export async function markSeen(url: string, reason: 'used' | 'skip') {
  if (!url) return;
  await ensureSchema();
  await sql()`INSERT INTO seen (url, reason) VALUES (${url}, ${reason}) ON CONFLICT (url) DO UPDATE SET reason = EXCLUDED.reason, at = now()`;
}

export async function seenUrls(): Promise<Map<string, string>> {
  await ensureSchema();
  const rows = (await sql()`SELECT url, reason FROM seen WHERE at > now() - interval '60 days'`) as Row[];
  return new Map(rows.map((r) => [r.url as string, r.reason as string]));
}

export async function previousNews() {
  await ensureSchema();
  return await sql()`SELECT id, title, status, sources, created_at FROM drafts
    WHERE kind = 'news' AND (status <> 'published' OR coalesce(published_at,created_at) > now() - interval '60 days')
    ORDER BY updated_at DESC` as PreviousNews[];
}

export async function counts() {
  await ensureSchema();
  const rows = (await sql()`SELECT
      count(*) FILTER (WHERE status = 'published' AND published_at > now() - interval '7 days') AS published_week,
      count(*) FILTER (WHERE status = 'draft') AS drafts,
      count(*) FILTER (WHERE status = 'review') AS review,
      count(*) FILTER (WHERE status IN ('approved', 'scheduled')) AS ready
    FROM drafts`) as Row[];
  const r = rows[0] ?? {};
  return {
    publishedWeek: Number(r.published_week ?? 0),
    drafts: Number(r.drafts ?? 0),
    review: Number(r.review ?? 0),
    ready: Number(r.ready ?? 0),
  };
}

export async function customDates() {
  await ensureSchema();
  return ((await sql()`SELECT id, md, name FROM custom_dates ORDER BY md`) as Row[]).map((r) => ({
    id: Number(r.id),
    md: r.md as string,
    name: r.name as string,
  }));
}

export async function addCustomDate(md: string, name: string) {
  await ensureSchema();
  await sql()`INSERT INTO custom_dates (md, name) VALUES (${md}, ${name})`;
}

export async function deleteCustomDate(id: number) {
  await ensureSchema();
  await sql()`DELETE FROM custom_dates WHERE id = ${id}`;
}
