export type Evidence = {
  name: string;
  url: string;
  kind: 'Стаття' | 'Анонс RSS' | 'Архів Telegram' | 'Без тексту';
  body: string;
  references?: string[];
};

const months = ['січня','лютого','березня','квітня','травня','червня','липня','серпня','вересня','жовтня','листопада','грудня'];
const links = /https?:\/\/[^\s<>"«»]+/giu;
const values = /(?<![\p{L}\d])(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{4}|\d{1,2}\s+(?:січня|лютого|березня|квітня|травня|червня|липня|серпня|вересня|жовтня|листопада|грудня)(?:\s+\d{4})?|\d{1,2}:\d{2}|[+−-]?\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?(?:\s*(?:тис(?:яч[іау]?)?|млн|мільйон(?:и|ів|а)?|млрд|мільярд(?:и|ів|а)?)\.?)?(?:\s*(?:%|відсот(?:ків|ки|ок|ка)|грн|гривень|гривні|гривня|євро|долар(?:и|ів|а)?|км|кг))?)(?![\p{L}\d])/giu;
function clean(text:string) {
  return text.replace(/\*\*|__/g,'').replace(/[’ʼ]/g,"'").replace(/\s+/g,' ').trim();
}

function valueKey(raw:string) {
  const text = raw.toLowerCase().replace('−','-');
  const date = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (date) return date[3]+'-'+date[2].padStart(2,'0')+'-'+date[1].padStart(2,'0');
  const [d,month,year] = text.split(' ');
  if (months.includes(month)) return (year ? year+'-' : '')+String(months.indexOf(month)+1).padStart(2,'0')+'-'+d.padStart(2,'0');
  return text.replace(/\s/g,'').replace(',','.').replace(/відсот\p{L}*/u,'%')
    .replace(/грив\p{L}*/u,'грн').replace(/долар\p{L}*/u,'долар')
    .replace(/мільйон(?:и|ів|а)?|млн\.?/u,'млн').replace(/мільярд(?:и|ів|а)?|млрд\.?/u,'млрд')
    .replace(/тис(?:яч[іау]?)?\.?/u,'тис');
}

function extract(text:string) {
  const body = clean(text.replace(links,' '));
  const claims = [...body.matchAll(values)].map(m=>({
    key:valueKey(m[0]), label:m[0], index:m.index, quote:false,
  }));
  for (const m of body.matchAll(/«([^«»]{4,400})»|“([^”]{4,400})”|"([^"]{4,400})"/gu)) {
    claims.push({key:(m[1]||m[2]||m[3]).toLowerCase(), label:m[0], index:m.index, quote:true});
  }
  return {body,claims};
}

function near(body:string, index:number, length:number) {
  return body.slice(Math.max(0,index-55), index+Math.min(length,100)+55);
}

function contextTerms(s:string) {
  return new Set((s.toLowerCase().match(/\p{L}{5,}/gu) ?? []).map(w=>w.slice(0,5)));
}

function dimension(key:string) {
  return key.replace(/^[+-]/,'').replace(/\d+(?:\.\d+)?/g,'#').replace(/тис|млн|млрд/,'');
}

export function checkFacts(text:string, evidence:Evidence[], knownUrls:string[]) {
  const draft = extract(text);
  const docs = evidence.map(doc=>extract(doc.body.slice(0,80000)));
  const unique = [...new Map(draft.claims.map(c=>[c.quote+'|'+c.key,c])).values()];
  const findings = unique.slice(0,40).map(claim=>{
    const context = near(draft.body,claim.index,claim.label.length);
    const terms = contextTerms(context);
    const matches: {source:number; excerpt:string}[] = [];
    const alternatives: {source:number; excerpt:string}[] = [];
    docs.forEach(({body,claims},source)=>{
      const hit = claim.quote ? body.toLowerCase().indexOf(claim.key)
        : claims.find(c=>!c.quote && c.key===claim.key)?.index ?? -1;
      if (hit>=0) {
        matches.push({source,excerpt:near(body,hit,claim.label.length)});
        return;
      }
      if (claim.quote || terms.size<2) return;
      const other = claims.find(c=>{
        if (c.quote || dimension(c.key)!==dimension(claim.key)) return false;
        const nearby = contextTerms(near(body,c.index,c.label.length));
        return [...terms].filter(w=>nearby.has(w)).length>=2;
      });
      if (other) alternatives.push({source,excerpt:near(body,other.index,other.label.length)});
    });
    return {label:claim.label,context,matches,alternatives};
  });
  const urls = [...new Set((text.match(links) ?? []).map(u=>u.replace(/[.,;:!)]+$/,'')))];
  return {
    findings, truncated:unique.length>40,
    sources:evidence.map(({name,url,kind})=>({name,url,kind})),
    extraLinks:urls.filter(u=>!knownUrls.includes(u)),
  };
}

export type FactReport = ReturnType<typeof checkFacts>;
