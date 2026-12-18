import type { FoundEvent } from './ai';
import type { Settings } from './db';

export const defaults = { topic:25, local:20, impact:15, trust:15, freshness:10, practical:10, coverage:5 };
export type Weights = typeof defaults;
export const labels: Record<keyof Weights,string> = {
  topic:'Відповідність темі', local:'Львівщина', impact:'Суспільна важливість',
  trust:'Довіра до джерела', freshness:'Свіжість', practical:'Практична користь', coverage:'Різні джерела',
};
export const criteria = Object.keys(defaults) as (keyof Weights)[];
export type Breakdown = { label: string; points: number; weight: number }[];

function bounded(n: number, fallback: number) {
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : fallback;
}

export function validWeights(input: Partial<Weights> = {}) {
  const weights = {...defaults};
  for (const k of criteria) weights[k] = bounded(input?.[k] ?? defaults[k],defaults[k]);
  if (!criteria.some(k => weights[k])) throw new Error('Задайте вагу хоча б одного критерію');
  return weights;
}

type Options = Pick<Settings,'weights'|'feedTrust'>;
export function editorialRank<T extends FoundEvent>(items: T[], settings: Options, now: number, lvivFirst: boolean) {
  const weights = validWeights(settings.weights);
  if (!lvivFirst) weights.local = 0;
  if (!criteria.some(k => weights[k])) weights.topic = 100;
  const total = criteria.reduce((sum,k) => sum + weights[k], 0);
  return items.map(item => {
    const text = (item.title + ' ' + item.summary).toLowerCase();
    const origins = new Map<string,number>();
    let latest = 0;
    for (const source of item.sources) {
      const u = new URL(source.url);
      const host = u.hostname.replace(/^www\./,'');
      const channel = host === 't.me' ? u.pathname.split('/')[1].toLowerCase() : '';
      const key = channel ? 'https://t.me/s/' + channel : source.feed;
      const trust = bounded(key ? settings.feedTrust[key] : 50, 50);
      const origin = channel ? '@' + channel : host;
      origins.set(origin, Math.max(trust, origins.get(origin) ?? 0));
      const published = Date.parse(source.publishedAt ?? '');
      if (published <= now) latest = Math.max(latest, published);
    }
    const values: Weights = {
      topic: bounded(item.score,0) / 100,
      local: /львів|львов|дрогобич|стрийськ|самбір|шептицьк/i.test(text + ' ' + item.region) ? 1 : 0,
      impact: /закон|постанов|рішенн|реформ|полонен|евакуац|безпек|ветеран|військов/.test(text) ? 1 : 0,
      trust: Math.max(0,...origins.values()) / 100,
      freshness: latest ? Math.pow(0.5, (now - latest) / 86400000) : 0,
      practical: /як отримати|подати заяв|реєстрац|дедлайн|виплат|пільг|допомог|консультац|компенсац|інструкц/.test(text) ? 1 : 0,
      coverage: Math.min(1, Math.max(0,origins.size - 1) / 2),
    };
    const breakdown = criteria.filter(k => weights[k]).map(k => ({
      label:labels[k], weight:weights[k], points: Math.round(1000 * weights[k] * values[k] / total) / 10,
    }));
    const score = Math.round(100 * criteria.reduce((n,k) => n + values[k]*weights[k],0) / total);
    return {...item, score, breakdown};
  }).sort((a,b) => b.score - a.score);
}
