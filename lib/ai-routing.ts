import { managed, meteredFetch } from './ai-meter';
import { writer } from './writer';
import { localRank, rankRss, rankProviders } from './rss-rank';
import { reviewClaims } from './claim-review';
import { sql } from './db';
import type { Evidence } from './fact-check';
import type { Article } from './rss';
import type { FoundEvent } from './ai';
import type { Source } from './db';
import type { TgPost } from './telegram';

export function localPosts(posts:TgPost[],topic:string):FoundEvent[] {
  const items=posts.map(p=>({feed:p.channel,url:p.url,title:p.text.split('\n')[0].slice(0,140),summary:p.text,published:p.date}));
  return localRank(items,topic).map(({id,score})=>{
    const p=posts[id];
    return {title:items[id].title,summary:p.text,score,facts:[],numbers:[],template:'A',check:'Перевірте оригінал допису.',
      region:'',date:p.date.slice(0,10),why:'Збіг за словами',sources:[{type:'telegram',name:'@'+p.channel,url:p.url,publishedAt:p.date}]};
  });
}

const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

export async function rankArticles(items: Article[], topic:string) {
  const preferred = process.env.RSS_RANKER || 'local';
  const local = (mode:string) => ({ranks:localRank(items,topic),mode});
  if (!items.length || preferred==='local' || writer()==='manual') return local('Локальний пошук за словами');
  // An API key configured for manual reviews never enables automatic cloud ranking.
  const providers = rankProviders();
  if (preferred==='auto' && !providers.length) return local('Локальний пошук за словами');
  for (const provider of providers) {
    if (writer()==='gemini' && provider!=='gemini') continue;
    if (provider==='gemini' && writer()==='ollama') continue;
    if (provider==='ollama' && process.env.VERCEL) continue;
    const model = provider==='gemini' ? geminiModel : process.env.OLLAMA_MODEL!;
    try {
      const input = [topic,items.map(a=>[a.title,a.summary.slice(0,180)])];
      return await managed(sql(),{provider,model,task:'rank'},input,
        usage=>rankRss(items,topic,{...process.env,RSS_RANKER:provider},meteredFetch(usage),true));
    } catch { /* Try only the configured local fallback. */ }
  }
  return local('Ліміт або помилка моделі. Використано пошук за словами');
}

export async function rssEvents(items:Article[], topic:string, links:Map<string,Source[]>) {
  const {ranks,mode} = await rankArticles(items,topic);
  const hits = ranks.map(({id,score}):FoundEvent=>{
    const a = items[id];
    return {
      title:a.title, summary:a.summary, score, facts:[], numbers:[], template:'A',
      check:'Перед публікацією звірте матеріал із джерелом.', region:'',
      date:a.published.slice(0,10), why:'Відповідність темі', sources:links.get(a.url) ?? [],
    };
  });
  return {hits,mode};
}

export async function reviewWithCache(text:string, evidence:Evidence[]) {
  if (writer()==='manual' || writer()==='ollama') throw new Error('Хмарну перевірку вимкнено.');
  if (!process.env.GEMINI_API_KEY) throw new Error('Для перевірки Gemini потрібен GEMINI_API_KEY на сервері.');
  if (!evidence.some(e=>e.body.trim())) throw new Error('Немає текстів для змістової перевірки.');
  return managed(sql(),{provider:'gemini',model:geminiModel,task:'review'},[text,evidence],
    usage=>reviewClaims(text,evidence,process.env,meteredFetch(usage)));
}
