import type { Article } from './rss';

export async function articleSimilarity(items: Article[], model = process.env.OLLAMA_EMBED_MODEL, request = fetch) {
  const fallback = () => 0;
  if (!model || items.length < 2) return fallback;
  try {
    const response = await request('http://127.0.0.1:11434/api/embed', {
      method:'POST', headers:{'Content-Type':'application/json'}, redirect:'error',
      signal:AbortSignal.timeout(10000),
      body:JSON.stringify({model,input:items.map(a=>a.title+'\n'+a.summary.slice(0,350))}),
    });
    if (!response.ok) throw new Error();
    const vectors = (await response.json()).embeddings;
    if (!Array.isArray(vectors) || vectors.length !== items.length) throw new Error();
    const normalized = new Map<Article,number[]>();
    for (const [i,v] of vectors.entries()) {
      if (!Array.isArray(v) || v.length !== vectors[0].length || !v.every(Number.isFinite)) throw new Error();
      const length = Math.sqrt(v.reduce((sum,x)=>sum+x*x,0));
      if (!length || !Number.isFinite(length)) throw new Error();
      normalized.set(items[i],v.map(x=>x/length));
    }
    return (a:Article,b:Article) => {
      const x = normalized.get(a), y = normalized.get(b);
      return x && y ? x.reduce((sum,n,i)=>sum+n*y[i],0) : 0;
    };
  } catch {
    console.warn('Ollama embeddings unavailable, using local text matching');
    return fallback;
  }
}
