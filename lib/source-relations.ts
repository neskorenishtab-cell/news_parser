import type { Evidence } from './fact-check';

function origin(raw:string) {
  const url = new URL(raw);
  const host = url.hostname.replace(/^www\./,'');
  if (host === 't.me' || host === 'telegram.me') {
    return '@' + url.pathname.replace(/^\/s\//,'/').split('/')[1].toLowerCase();
  }
  return host;
}

// Compare five-word sequences so recurring topic words alone are insufficient.
function phrases(text:string) {
  const tokens = text.toLowerCase().replace(/https?:\/\/\S+/g,'').match(/[\p{L}\d]+/gu) ?? [];
  const parts = new Set<string>();
  for (let i=0; i+5<=tokens.length; i++) parts.add(tokens.slice(i,i+5).join(' '));
  return parts;
}

export function sourceRelations(evidence:Evidence[], key:(url:string)=>string) {
  const docs = evidence.map((e,index)=>({
    index, url:key(e.url), origin:origin(e.url), refs:new Set((e.references ?? []).map(key)),
    phrases:phrases(e.body.slice(0,20000)),
  }));
  const relations:{left:number;right:number;reasons:string[]}[] = [];
  for (const a of docs) for (const b of docs.slice(a.index+1)) {
    const reasons:string[] = [];
    if (a.origin===b.origin) reasons.push('Спільний домен або канал');
    if (a.refs.has(b.url) || b.refs.has(a.url)) reasons.push('Одне видання посилається на інше');
    if ([...a.refs].some(r=>b.refs.has(r))) reasons.push('Посилаються на ту саму адресу');
    const shorter = Math.min(a.phrases.size,b.phrases.size);
    if (shorter >= 20 && [...a.phrases].filter(p=>b.phrases.has(p)).length / shorter >= 0.65)
      reasons.push('Значна частина тексту повторюється');
    if (reasons.length) relations.push({left:a.index,right:b.index,reasons});
  }
  return relations;
}
