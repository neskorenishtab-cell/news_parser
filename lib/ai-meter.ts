import { createHash } from 'node:crypto';
import type { sql } from './db';

type Query = ReturnType<typeof sql>;
type Provider = 'claude' | 'gemini' | 'ollama';
type Scope = { provider:Provider; model:string; task:string; ttl?:number };
export type Usage = {input:number; output:number; searches:number};
export type Totals = Usage & {provider:Provider; calls:number; errors:number; hits:number};
const cache = new Map<string,{until:number;value:unknown}>();
const running = new Map<string,Promise<unknown>>();
const initialized = new WeakMap<Query,Promise<void>>();

export function dailyLimit(provider:Provider, env=process.env) {
  if (provider==='ollama') return null;
  const value = env[provider.toUpperCase()+'_DAILY_LIMIT']?.trim();
  if (!value) return null;
  if (!/^\d+$/.test(value) || Number(value)>1000000) throw new Error('Некоректний денний ліміт AI');
  return Number(value);
}

async function setup(q:Query) {
  if (!initialized.has(q)) {
    initialized.set(q,(async()=>{
      await q`CREATE TABLE IF NOT EXISTS ai_daily (
        day date NOT NULL, provider text NOT NULL, calls int NOT NULL DEFAULT 0,
        hits int NOT NULL DEFAULT 0, errors int NOT NULL DEFAULT 0,
        input bigint NOT NULL DEFAULT 0, output bigint NOT NULL DEFAULT 0,
        searches int NOT NULL DEFAULT 0, PRIMARY KEY(day,provider))`;
    })().catch(err=>{initialized.delete(q); throw err;}));
  }
  await initialized.get(q);
}

export async function totals(q:Query) {
  await setup(q);
  const rows = await q`SELECT provider,calls,hits,errors,input::float8,output::float8,searches
    FROM ai_daily WHERE day=(now() AT TIME ZONE 'Europe/Kyiv')::date ORDER BY provider` as Totals[];
  return rows;
}

async function execute<T>(q:Query, scope:Scope, run:(usage:Usage)=>Promise<T>, limit:number|null) {
  const {provider} = scope;
  if (limit===0) throw new Error('Запити до '+provider+' вимкнені денним лімітом');
  const rows = await q`INSERT INTO ai_daily (day,provider,calls)
    VALUES ((now() AT TIME ZONE 'Europe/Kyiv')::date,${provider},1)
    ON CONFLICT (day,provider) DO UPDATE SET calls=ai_daily.calls+1
    WHERE ${limit}::int IS NULL OR ai_daily.calls < ${limit}::int RETURNING day::text` as {day:string}[];
  if (!rows.length) throw new Error('Вичерпано денний ліміт запитів до '+provider);
  const usage:Usage = {input:0,output:0,searches:0};
  let failed = 1;
  try {
    const value = await run(usage);
    failed = 0;
    return value;
  } finally {
    try {
      await q`UPDATE ai_daily SET errors=errors+${failed}, input=input+${usage.input},
        output=output+${usage.output}, searches=searches+${usage.searches}
        WHERE day=${rows[0].day}::date AND provider=${provider}`;
    } catch { console.warn('AI usage update failed'); }
  }
}

export async function managed<T>(q:Query, scope:Scope, input:unknown, run:(usage:Usage)=>Promise<T>,
  limit=dailyLimit(scope.provider)):Promise<T> {
  await setup(q);
  const key = createHash('sha256').update(JSON.stringify([scope,input])).digest('hex');
  const now = Date.now();
  for (const [id,entry] of cache) if (entry.until<=now) cache.delete(id);
  const hit = cache.get(key);
  const pending = running.get(key);
  if (hit || pending) {
    const result = hit ? hit.value : await pending;
    try {
      await q`INSERT INTO ai_daily(day,provider,hits) VALUES ((now() AT TIME ZONE 'Europe/Kyiv')::date,${scope.provider},1)
        ON CONFLICT(day,provider) DO UPDATE SET hits=ai_daily.hits+1`;
    } catch { console.warn('AI cache counter unavailable'); }
    return structuredClone(result) as T;
  }
  const work = execute(q,scope,run,limit);
  running.set(key,work);
  try {
    const value = await work;
    const ttl = scope.ttl ?? 600000;
    if (ttl>0) {
      if (cache.size>=64) cache.delete(cache.keys().next().value!);
      cache.set(key,{until:Date.now()+ttl,value:structuredClone(value)});
    }
    return value;
  } finally { running.delete(key); }
}

export function meteredFetch(usage:Usage, request=fetch):typeof fetch {
  return async (url,opts)=>{
    const response = await request(url,opts);
    if (response.ok) {
      const data = await response.clone().json().catch(()=>null);
      const meta = data?.usageMetadata;
      usage.input = meta?.promptTokenCount ?? data?.prompt_eval_count ?? 0;
      usage.output = meta ? Math.max(0,(meta.totalTokenCount ?? usage.input + (meta.candidatesTokenCount ?? 0))-usage.input)
        : data?.eval_count ?? 0;
    }
    return response;
  };
}
