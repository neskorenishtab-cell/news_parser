'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { member, tracked } from '@/lib/access';
import { recordSearch } from '@/lib/analytics';
import { morningLimit, reviewDecision } from '@/lib/automation';
import {
  addCustomDate,
  createDraft,
  deleteCustomDate,
  deleteDraft,
  getDraft,
  getSettings,
  markSeen,
  saveSettings,
  seenUrls,
  previousNews,
  type CardFields,
  type Format,
  type Settings,
  type Status,
  type Template,
} from '@/lib/db';
import { rewrite, searchNews, writeDigest, writeFromEvent, writeGreeting, type FoundEvent } from '@/lib/ai';
import { channelHandle, selectPosts } from '@/lib/telegram';
import { searchWindow } from '@/lib/search-period';
import { feeds } from '@/lib/feed-catalog';
import { collectFeeds, collectTelegram } from '@/lib/feed-store';
import { rssEvents, reviewWithCache, localPosts } from '@/lib/ai-routing';
import { writer } from '@/lib/writer';
import { channelKey, intervalFor } from '@/lib/source-policy';
import { editorialRank, validWeights, type Breakdown } from '@/lib/editorial';
import { groupEvents, urlKey, type EventInfo } from '@/lib/events';
import { readCitations, readFeedText, type Citation } from '@/lib/article';
import { checkFacts, type Evidence, type FactReport } from '@/lib/fact-check';
import { evidenceRows } from '@/lib/archive';
import type { Review } from '@/lib/claim-review';
import { sourceRelations } from '@/lib/source-relations';
import { sql, ensureSchema } from '@/lib/db';
import { history, saveContent, type Content } from '@/lib/versions';
import { headlines } from '@/lib/ai';
import { draftFromEvent } from '@/lib/morning';
import { publishDraft } from '@/lib/publish';
import { schedule, confirmMissing, finishDelivery } from '@/lib/delivery';
import { kyivLocalToIso, isoToKyivLocal } from '@/lib/dates';

async function me() {
  return (await member()).name;
}

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
async function safe<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    await member();
    return { ok: true, data: await fn() };
  } catch (e) {
    const msg = (e as Error).message || 'Помилка';
    if (msg === 'NEXT_REDIRECT' || (e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e;
    return { ok: false, error: msg };
  }
}

// ---------- search ----------
export type SearchInput = {
  topic: string;
  hours: number;
  region: string;
  lvivFirst: boolean;
  web: boolean;
  official: boolean;
  telegram: boolean;
  rss: boolean;
};

export type SearchHit = FoundEvent & EventInfo & { breakdown?: Breakdown };

export async function searchAction(p: SearchInput): Promise<Result<{hits: SearchHit[]; failed: string[]; mode?: string; channels?: { total: number; selected: number; warnings: string[] }}>> {
  return safe(async () => {
    if (!p.topic.trim()) throw new Error('Напишіть тему');
    const s = await getSettings();
    const [seen, history] = await Promise.all([seenUrls(), previousNews()]);
    const range = searchWindow(p.hours);
    const [telegram, { articles, links, failed }] = await Promise.all([
      p.telegram && s.channels.length ? collectTelegram(s.channels, range) : null,
      collectFeeds(p.rss ? s.feeds : [], range, p.topic, seen, s.feedTrust, history),
    ]);
    if (writer()!=='claude' || (p.rss && !p.web && !p.official && !p.telegram)) {
      const { hits, mode } = await rssEvents(articles, p.topic, links);
      const posts=telegram?localPosts(selectPosts(telegram.posts,p.topic,[...seen.keys()]),p.topic):[];
      hits.push(...posts);
      const ranked=editorialRank(groupEvents(hits,history,seen),s,range.until,p.lvivFirst);
      await recordSearch(sql(),'manual',ranked);
      return {hits:ranked, failed, mode,channels:telegram?{
        total:telegram.posts.length,selected:posts.length,warnings:telegram.warnings,
      }:undefined};
    }
    const selected = telegram ? selectPosts(telegram.posts, p.topic, [...seen.keys()]) : null;
    const found = await searchNews({
      articles,
      topic: p.topic,
      range,
      region: p.region,
      lvivFirst: p.lvivFirst,
      web: p.web,
      official: p.official,
      telegram: selected,
      exclude: [...seen.keys()].filter((u) => seen.get(u) === 'used'),
      settings: s,
    });
    const hits = groupEvents(found.map(e => ({...e,
      sources:e.sources.flatMap(source => links.get(source.url) ?? [source]),
    })), history, seen);
    const ranked=editorialRank(hits,s,range.until,p.lvivFirst);
    await recordSearch(sql(),'manual',ranked);
    return { hits: ranked, failed, channels: telegram ? {
      total: telegram.posts.length, selected: selected?.length ?? 0, warnings: telegram.warnings,
    } : undefined };
  });
}

export type DraftReport = FactReport & {
  relations: ReturnType<typeof sourceRelations>;
  semantic?: Review;
  semanticError?: string;
};

export async function checkDraftAction(id:number, text:string, gemini=false): Promise<Result<DraftReport>> {
  return safe(async () => {
    if (typeof text !== 'string' || !text.trim() || text.length > 20000)
      throw new Error('Для перевірки потрібно від 1 до 20 000 символів');
    const draft = await getDraft(id);
    if (!draft) throw new Error('Чернетку не знайдено');
    const urls = [...new Set(draft.sources.map(s=>s.url))];
    const {articles,posts} = await evidenceRows(sql(),urls);
    const archived = new Set([...articles,...posts].map(a=>a.url));
    const selected = urls.filter(url=>archived.has(url)).slice(0,5);
    const evidence = await Promise.all(selected.map(async (url):Promise<Evidence>=>{
      const post = posts.find(p=>p.url===url);
      if (post) return {name:'@'+post.channel,url,kind:'Архів Telegram',body:post.text};
      const row = articles.find(a=>a.url===url)!;
      const feed = feeds.find(f=>f.url===row.feed);
      const page = feed ? await readFeedText(url,feed.url).catch(()=>null) : null;
      return {name:feed?.name ?? 'RSS',url,kind:page?.text?'Стаття':'Анонс RSS',
        body:page?.text || row.title+'\n'+row.summary, references:page?.references};
    }));
    const relations = sourceRelations(evidence,urlKey);
    for (const url of urls) {
      if (!selected.includes(url)) evidence.push({name:draft.sources.find(s=>s.url===url)!.name,
        url,kind:'Без тексту',body:''});
    }
    const report:DraftReport = {...checkFacts(text,evidence,urls),relations};
    if (gemini === true) {
      try {
        report.semantic = await reviewWithCache(text,evidence);
      } catch (error) {
        report.semanticError = error instanceof Error ? error.message : 'Помилка перевірки Gemini';
      }
    }
    return report;
  });
}

export type CitationReport = {
  checked: number;
  unavailable: string[];
  citations: (Citation & { from: string[] })[];
};

export async function citationsAction(urls:string[]): Promise<Result<CitationReport>> {
  return safe(async () => {
    if (!Array.isArray(urls) || !urls.length || urls.length > 5 ||
        urls.some(url=>typeof url !== 'string' || url.length > 1800)) throw new Error('Некоректний список статей');
    const settings = await getSettings();
    const active = feeds.filter(f=>settings.feeds.includes(f.url));
    if (!active.length) throw new Error('Немає активних RSS-джерел');
    const rows = await sql()`SELECT DISTINCT ON (url) url,feed FROM feed_articles
      WHERE url = ANY(${urls}::text[]) AND feed = ANY(${active.map(f=>f.url)}::text[])` as {url:string;feed:string}[];
    if (!rows.length) throw new Error('Статей немає в архіві активних стрічок');
    const pages = await Promise.all(rows.map(async row => ({
      name:active.find(f=>f.url===row.feed)!.name,
      links:await readCitations(row.url,row.feed).catch(()=>null),
    })));
    const citations = new Map<string,Citation & {from:string[]}>();
    for (const page of pages) for (const link of page.links ?? []) {
      const key = urlKey(link.url);
      const old = citations.get(key);
      const item = old && (!link.explicit || old.explicit) ? old : {...link,from:old?.from ?? []};
      if (!item.from.includes(page.name)) item.from.push(page.name);
      citations.set(key,item);
    }
    return {
      checked:pages.filter(p=>p.links !== null).length,
      unavailable:pages.filter(p=>p.links === null).map(p=>p.name),
      citations:[...citations.values()].sort((a,b)=>Number(b.explicit)-Number(a.explicit) || b.from.length-a.from.length),
    };
  });
}

export async function skipAction(urls: string[]) {
  await member();
  await Promise.all(urls.map((u) => markSeen(u, 'skip')));
}

export async function manualAction(): Promise<Result<number>> {
  const r=await safe(async()=> (await createDraft({origin:'manual',title:'Нова чернетка',author:await me()})).id);
  if (r.ok) redirect('/drafts/'+r.data);
  return r;
}

export async function postFromNewsAction(ev: FoundEvent): Promise<Result<number>> {
  const r = await safe(async () => (await draftFromEvent(ev, await me(), 'search')).id);
  if (r.ok) redirect(`/drafts/${r.data}`);
  return r;
}

export async function digestAction(events: FoundEvent[]): Promise<Result<number>> {
  const r = await safe(async () => {
    if (events.length < 2) throw new Error('Виберіть щонайменше дві новини');
    const s = await getSettings();
    const w = await writeDigest(events, s);
    const d = await createDraft({
      kind: 'digest',
      author: await me(),
      origin: 'search',
      title: w.headline || 'Головне за тиждень',
      sources: events.flatMap((e) => e.sources.slice(0, 1)),
      headline: w.headline || 'Головне за тиждень',
      tag: w.tag || 'ДАЙДЖЕСТ',
      template: 'A',
      text: w.text,
      fields: w.fields,
    });
    return d.id;
  });
  if (r.ok) redirect(`/drafts/${r.data}`);
  return r;
}

// ---------- own event ----------
export type EventInput = { type: string; date: string; title: string; notes: string; thanks: string; quote: string; photos: string[] };

export async function eventAction(e: EventInput): Promise<Result<number>> {
  const r = await safe(async () => {
    if (!e.title.trim() && !e.notes.trim()) throw new Error('Напишіть назву або нотатки');
    const s = await getSettings();
    const w = await writeFromEvent({ ...e, photos: e.photos.length }, s);
    const d = await createDraft({
      kind: 'event',
      author: await me(),
      origin: 'event',
      title: e.title || w.headline,
      headline: w.headline || e.title,
      tag: w.tag,
      template: w.template,
      text: w.text,
      fields: { ...w.fields, label: w.fields.label || `${e.type} · ${e.date}`.toUpperCase(), quote: w.fields.quote || e.quote || undefined },
      photos: e.photos,
    });
    return d.id;
  });
  if (r.ok) redirect(`/drafts/${r.data}`);
  return r;
}

// ---------- greetings ----------
export async function greetingAction(name: string, dateLabel: string): Promise<Result<number>> {
  const r = await safe(async () => {
    const s = await getSettings();
    const w = await writeGreeting(name, dateLabel, s);
    const d = await createDraft({
      kind: 'greeting',
      author: await me(),
      origin: 'calendar',
      title: name,
      headline: w.headline || name,
      tag: 'СВЯТО',
      template: 'E',
      text: w.text,
      fields: { ...w.fields, date: dateLabel },
    });
    return d.id;
  });
  if (r.ok) redirect(`/drafts/${r.data}`);
  return r;
}

export async function addDateAction(form: FormData) {
  await member();
  const date = String(form.get('date') || '');
  const name = String(form.get('name') || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && name) await addCustomDate(date.slice(5), name);
  revalidatePath('/calendar');
}

export async function deleteDateAction(id: number) {
  await tracked('editor','Видалення дати',null,()=>deleteCustomDate(id));
  revalidatePath('/calendar');
}

// ---------- drafts ----------
export type DraftPatch = { headline?: string; tag?: string; template?: Template; format?: Format; text?: string; fields?: CardFields; photos?: string[] };

export async function saveDraftAction(id: number, patch: DraftPatch, expected:number) {
  return safe(async () => {
    await ensureSchema();
    const user=await member();
    return saveContent(sql(),id,expected,patch,user.name,user.role==='author');
  });
}

export async function versionsAction(id:number,before:number) {
  return safe(async()=>{
    await ensureSchema();
    return history(sql(),id,before);
  });
}

async function editable(id:number,expected:number) {
  const d = await getDraft(id);
  if (!d || d.status==='published' || d.revision!==expected) throw new Error('Версія змінилася. Оновіть сторінку.');
  return d;
}

export async function headlinesAction(id:number,expected:number) {
  return safe(async()=>{
    const d=await editable(id,expected);
    if (!d.text.trim()) throw new Error('Додайте текст поста');
    return headlines(d.text,await getSettings());
  });
}

export async function rewriteAction(id: number, instruction: string, expected:number):Promise<Result<Content>> {
  return safe(async () => {
    const d = await editable(id,expected);
    const s = await getSettings();
    const w = await rewrite(d, instruction, s);
    return { text:w.text,headline:w.headline || d.headline,template:w.template,fields:{...d.fields,...w.fields},
      tag:d.tag,format:d.format,photos:d.photos };
  });
}

export async function statusAction(id:number, revision:number, from:Status, status:Status, note?:string): Promise<Result<Status>> {
  return safe(async () => {
    await ensureSchema();
    const submit=from==='draft' && status==='review';
    const result=await tracked(submit?'author':'editor',submit?'На погодження':
      status==='draft'?'На доопрацювання':from==='scheduled'?'Скасування розкладу':'Погодження',
      id,()=>reviewDecision(sql(),id,revision,from,status,note));
    revalidatePath('/');
    return result;
  });
}

export async function scheduleAction(id:number,local:string,revision:number,from:Status): Promise<Result<string>> {
  return safe(async () => {
    if (!local) throw new Error('Оберіть дату й час');
    const iso = kyivLocalToIso(local);
    if (isoToKyivLocal(iso)!==local) throw new Error('Цей час не існує за київським календарем.');
    if (new Date(iso) < new Date()) throw new Error('Цей час уже минув');
    await ensureSchema();
    await tracked('editor','Планування',id,()=>schedule(sql(),id,revision,from,iso));
    revalidatePath('/calendar');
    return iso;
  });
}

export async function publishAction(id:number,revision:number,from:Status): Promise<Result<string>> {
  return safe(async () => {
    const sent=await tracked('editor','Публікація',id,async()=>{
      const result=await publishDraft(id,revision,from);
      if (!result) throw new Error('Пост змінився або вже обробляється. Оновіть сторінку.');
      return result;
    });
    revalidatePath('/');
    return sent;
  });
}

export async function verifyDeliveryAction(id:number,key:string,messageId:number|null,photoId?:number):Promise<Result<true>> {
  return safe(async()=>{
    await ensureSchema();
    await tracked('editor','Перевірка доставки',id,async()=>{
      if (messageId===null) await confirmMissing(sql(),id,key,photoId);
      else await finishDelivery(sql(),id,key,messageId,true);
    });
    revalidatePath('/');
    return true as const;
  });
}

export async function deleteDraftAction(id: number) {
  await tracked('admin','Видалення чернетки',id,()=>deleteDraft(id));
  revalidatePath('/drafts');
  redirect('/drafts');
}

// ---------- settings ----------
export async function saveSettingsAction(s: Settings): Promise<Result<true>> {
  return safe(async () => {
    await member('admin');
    const channels = [...new Set(s.channels.map(channelHandle).filter(Boolean))];
    if (channels.some(c => !/^[a-z0-9_]{4,64}$/.test(c))) throw new Error('Перевірте назви публічних Telegram-каналів');
    const keys = [...feeds.map(f => f.url), ...channels.map(channelKey)];
    await tracked('admin','Зміна налаштувань',null,()=>saveSettings({
      ...s,
      topics: s.topics.map((t) => t.trim()).filter(Boolean),
      morningLimit: morningLimit(s.morningLimit),
      morningReview: s.morningReview===true,
      channels,
      weights: validWeights(s.weights),
      intervals: Object.fromEntries(keys.map(url => [url, intervalFor(s.intervals?.[url])])),
      feeds: feeds.filter(f => s.feeds?.includes(f.url)).map(f => f.url),
      feedTrust: Object.fromEntries(keys.map(url => {
        const value = s.feedTrust?.[url];
        return [url, Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 50];
      })),
      trusted: s.trusted.map((t) => t.trim()).filter(Boolean),
      blocked: s.blocked.map((t) => t.trim()).filter(Boolean),
    }));
    revalidatePath('/', 'layout');
    return true as const;
  });
}
