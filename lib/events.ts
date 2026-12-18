import type { FoundEvent } from './ai';
import type { Source } from './db';
import type { Article } from './rss';

export type PreviousNews = { id: number; title: string; status: string; sources: Source[]; created_at: string };
export type EventInfo = { previousId?: number; seen: boolean; review?: string };

// Comparison only. Preserve the actual URL used for reading and publication.
export function urlKey(raw: string) {
  if (!URL.canParse(raw)) return raw;
  const u = new URL(raw);
  if (!/^https?:$/.test(u.protocol)) return raw;
  u.hash = '';
  u.hostname = u.hostname.replace(/^www\./, '');
  if (u.hostname === 't.me' || u.hostname === 'telegram.me') {
    const post = u.pathname.match(/^\/(?:s\/)?([\w]+)\/(\d+)\/?$/i);
    if (post) return 't.me/' + post[1].toLowerCase() + '/' + post[2];
  }
  for (const key of [...u.searchParams.keys()]) {
    if (/^(utm_.*|fbclid|gclid|_ga|mc_cid|mc_eid)$/i.test(key)) u.searchParams.delete(key);
  }
  u.searchParams.sort();
  return u.host + u.pathname.replace(/\/$/, '') + u.search;
}

const stop = new Set(['для','про','під','від','над','або','його','який','які','вже','також','фото','відео','оновлено']);
function words(text: string) {
  return new Set((text.toLowerCase().replace(/[’ʼ']/g,'').match(/\p{L}{3,}/gu) ?? [])
    .filter(w => !stop.has(w)).map(w => w.length >= 7 ? w.slice(0,-1) : w));
}

function overlap(a: Set<string>, b: Set<string>) {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.max(1,a.size,b.size);
}

function numbers(text: string) {
  return [...new Set(text.match(/\d+(?:[.,:]\d+)?%?/g) ?? [])].sort().join('|');
}

type Story = { title: string; summary?: string; at: number };
const day = 86400000;

// Conservative Ukrainian vocabulary for recurring editorial topics.
const concepts: [RegExp, string][] = [
  [/^льв(ів|ов)(і|а|у|ом)?$/, 'львів'],
  [/^(відкрил|відкрит|запрацюва|запустил|стартува)/, 'відкриття'],
  [/^ветеран/, 'ветеран'],
  [/^(підтримк|допомог)/, 'допомога'],
  [/^(центр|осеред)/, 'центр'],
  [/^(відновлен|реабілітац)/, 'реабілітація'],
  [/^(прийом|прийман|приймаю)/, 'прийом'],
  [/^(заявок|заявк|заяви|заяв$)/, 'заява'],
  [/^(ухвалил|затвердил|схвалил)/, 'схвалення'],
  [/^(спрямувал|виділил)/, 'фінансування'],
  [/^(грив|грн)/, 'гривня'],
];
function meanings(text: string) {
  const tokens = text.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  return new Set(tokens.filter(w=>!stop.has(w)).map(w=>concepts.find(([r])=>r.test(w))?.[1] ?? w));
}

function paraphrase(a: Story,b: Story,similarity: number) {
  const x = meanings(a.title), y = meanings(b.title);
  const shared = [...x].filter(w=>y.has(w));
  if (shared.length < 2) return false;
  const places = (s:string) => new Set((s.match(/\p{Lu}\p{Ll}{2,}/gu) ?? [])
    .flatMap(w=>[...meanings(w)]).filter(w=>w==='львів' || !concepts.some(([,c])=>c===w)));
  const left = places(a.title), right = places(b.title);
  if (left.size && right.size && overlap(left,right)<1) return false;
  if (shared.length >= 4 && overlap(x,y) >= 0.8) return true;
  return similarity >= 0.93 && Math.abs(a.at-b.at) <= day &&
    (overlap(left,right)>0 || shared.length>=3);
}

function compare(a: Story, b: Story, similarity = 0) {
  if (!Number.isFinite(a.at - b.at) || Math.abs(a.at - b.at) > 3 * day) return 'different';
  const left = words(a.title), right = words(b.title);
  const title = overlap(left,right);
  const body = a.summary && b.summary ? overlap(words(a.summary),words(b.summary)) : 0;
  if (Math.min(left.size,right.size) < 3) return 'different';
  const semantic = title < 1 && paraphrase(a,b,similarity);
  if (!semantic && title < 0.75 && !(title >= 0.5 && body >= 0.7)) return 'different';
  const negation = /(?:^|\s)(?:не|без|спростували|скасували|заперечили|відклали|зупинили|закрили|відмовили)(?:\s|$)/iu;
  if (negation.test(a.title) !== negation.test(b.title) ||
      (a.summary && b.summary && negation.test(a.summary) !== negation.test(b.summary))) return 'Опис події суперечливий';
  if (numbers(a.title) !== numbers(b.title)) return 'Відрізняються цифри або дати в заголовках';
  if (a.summary && b.summary && numbers(a.summary) !== numbers(b.summary)) return 'Відрізняються цифри або дати в описах';
  if (title === 1 && a.summary && b.summary && body < 0.15 && Math.min(words(a.summary).size,words(b.summary).size) >= 6)
    return 'Збігається заголовок, але змінився опис';
  if (semantic || title === 1 || (title >= 0.75 && body >= 0.55)) {
    const names = (text: string) => new Set(text.split(/\s+/).slice(1).filter(w=>/^\p{Lu}/u.test(w)).map(w=>w.toLowerCase()));
    const x = names(a.title), y = names(b.title);
    if (!semantic && x.size && y.size && overlap(x,y) === 0) return 'different';
    return 'same';
  }
  return 'Схожий заголовок із новими деталями';
}

function firstDate(sources: Source[], fallback: string) {
  const times = sources.map(s => Date.parse(s.publishedAt ?? '')).filter(Number.isFinite);
  return times.length ? Math.min(...times) : Date.parse(fallback);
}

function ordered(sources: Source[]) {
  const unique = new Map<string,Source>();
  for (const s of [...sources].sort((a,b) => firstDate([a],'') - firstDate([b],''))) {
    const key = urlKey(s.url);
    if (!unique.has(key)) unique.set(key,s);
  }
  return [...unique.values()];
}

// Group the shortlist before calling a ranker, retaining all links outside the model prompt.
export function bundleArticles(items: Article[], similarity: (a: Article,b: Article)=>number = () => 0) {
  const groups: Article[][] = [];
  for (const a of items) {
    const match = groups.find(([b]) => urlKey(a.url) === urlKey(b.url) ||
      compare({...a,at:Date.parse(a.published)}, {...b,at:Date.parse(b.published)}, similarity(a,b)) === 'same');
    if (match) match.push(a);
    else groups.push([a]);
  }
  return groups;
}

export function isRevision(a: Article, previous: Source | undefined) {
  return Boolean(previous?.rssTitle && (previous.rssTitle !== a.title ||
    numbers(a.summary.slice(0,350)) !== previous.rssNumbers));
}

export function articleSnapshot(a: Article) {
  return {rssTitle:a.title, rssNumbers:numbers(a.summary.slice(0,350))};
}

export function groupEvents<T extends FoundEvent>(items: T[], history: PreviousNews[], seen: Map<string,string>) {
  const known = new Map([...seen].map(([url,reason]) => [urlKey(url), reason]));
  const groups: (T & EventInfo)[] = [];
  const story = (e: FoundEvent) => ({title:e.title,summary:e.summary,at:firstDate(e.sources,e.date)});
  for (const item of items) {
    const sources = ordered(item.sources).filter(s => known.get(urlKey(s.url)) !== 'skip');
    if (!sources.length) continue;
    const current = {...item, sources, seen:false, review:undefined, previousId:undefined} as T & EventInfo;
    const keys = new Set(sources.map(s=>urlKey(s.url)));
    const match = groups.find(g => {
      const relation = compare(story(g),story(current));
      return relation === 'same' || (relation === 'different' && g.sources.some(s=>keys.has(urlKey(s.url))));
    });
    if (match) {
      match.sources = ordered([...match.sources,...sources]);
      match.score = Math.max(match.score,item.score);
      continue;
    }
    for (const g of groups) {
      const change = compare(story(g),story(current));
      if (change === 'different' || change === 'same') continue;
      g.review = change;
      current.review = change;
    }
    groups.push(current);
  }
  for (const g of groups) {
    const keys = new Set(g.sources.map(s=>urlKey(s.url)));
    g.seen = [...keys].some(key=>known.get(key)==='used');
    const exact = history.find(h=>h.sources.some(s=>keys.has(urlKey(s.url))));
    if (exact && g.sources.some(s => {
      const old = exact.sources.find(prev => urlKey(prev.url) === urlKey(s.url));
      return old?.rssTitle && s.rssTitle && (old.rssTitle !== s.rssTitle || old.rssNumbers !== s.rssNumbers);
    })) {
      g.review = 'Видання змінило заголовок або цифри за тим самим посиланням';
      g.previousId = exact.id;
      g.seen = false;
      continue;
    }
    for (const h of exact ? [exact] : history) {
      const earlier = { title:h.title, at:firstDate(h.sources,h.created_at) };
      const relation = compare(story(g),earlier);
      if (!exact && relation === 'different') continue;
      if (relation !== 'different' && relation !== 'same') {
        if (!g.previousId) {
          g.review = relation;
          g.previousId = h.id;
        }
        continue;
      }
      g.previousId = h.id;
      g.seen = h.status === 'published';
      break;
    }
  }
  return groups;
}
