import type { FoundEvent, Written } from './ai';
import type { Template } from './db';

export function writer(env=process.env) {
  switch (env.AI_MODE) {
    case 'ollama': return 'ollama';
    case 'gemini': return 'gemini';
    case 'claude': return 'claude';
    default: return 'manual';
  }
}

export function plainDraft(headline:string,text:string,tag='НОВИНИ',template:Template='A'):Written {
  return {headline:headline.trim().slice(0,90),text:text.trim(),tag,template,fields:{}};
}

export function newsDraft(ev:Pick<FoundEvent,'title'|'summary'|'sources'>) {
  const url=ev.sources[0]?.url;
  return plainDraft(ev.title,[ev.summary.trim() || ev.title,url && 'Джерело: '+url].filter(Boolean).join('\n\n'));
}

export function alternative(env=process.env):{provider:'gemini';model:string;key:string}|{provider:'ollama';model:string} {
  const provider=writer(env);
  if (provider==='gemini' && env.GEMINI_API_KEY && env.GEMINI_MODEL)
    return {provider,model:env.GEMINI_MODEL,key:env.GEMINI_API_KEY};
  if (provider==='ollama' && env.OLLAMA_MODEL && !env.VERCEL)
    return {provider,model:env.OLLAMA_MODEL};
  throw new Error('Перевірте режим написання та налаштування моделі. Автоматичне перемикання на інший сервіс вимкнене.');
}

export async function generateText(config:ReturnType<typeof alternative>,prompt:string,maxTokens:number,request=fetch) {
  const gemini=config.provider==='gemini';
  const endpoint=gemini?'https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(config.model)+':generateContent'
    :'http://127.0.0.1:11434/api/generate';
  const headers=new Headers({'Content-Type':'application/json'});
  if (gemini) headers.set('x-goog-api-key',config.key!);
  const res=await request(endpoint,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(90000),
    body:JSON.stringify(gemini?{
      contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',maxOutputTokens:maxTokens}
    }:{model:config.model,prompt,format:'json',stream:false,options:{num_predict:maxTokens}})});
  if (!res.ok) throw new Error(res.status===429?'Ліміт моделі вичерпано.':'Модель недоступна. Перевірте налаштування.');
  const data=await res.json();
  const candidate=data?.candidates?.[0];
  const text=gemini?candidate?.content?.parts?.filter((p:{thought?:boolean})=>!p.thought)
    .map((p:{text:string})=>p.text).join(''):data?.response;
  if (!text || (gemini?candidate.finishReason!=='STOP':!data.done || data.done_reason==='length'))
    throw new Error('Модель не завершила відповідь.');
  return text as string;
}
