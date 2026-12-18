'use client';
import { useState, useTransition } from 'react';
import type { FactReport } from '@/lib/fact-check';
import { checkDraftAction } from '../../../actions';

export default function FactPanel({id,text}:{id:number;text:string}) {
  const [pending,start] = useTransition();
  const [report,setReport] = useState<FactReport>();
  const [error,setError] = useState('');
  const check = () => start(async()=>{
    setError('');
    setReport(undefined);
    try {
      const result = await checkDraftAction(id,text);
      if (result.ok) setReport(result.data);
      else setError(result.error);
    } catch {
      setError('Перевірка перервалася. Спробуйте ще раз.');
    }
  });
  const available = report?.sources.filter(s=>s.kind!=='Без тексту').length ?? 0;
  const sorted = [...(report?.findings ?? [])].sort((a,b)=>
    Number(!!a.matches.length && !a.alternatives.length)-Number(!!b.matches.length && !b.alternatives.length));
  return <section className="box" style={{padding:16,display:'grid',gap:12,overflowWrap:'anywhere'}}>
    <div className="head-row" style={{alignItems:'center'}}>
      <b>Звірка з джерелами</b>
      <button className="btn sm" type="button" disabled={pending} onClick={check}>
        {pending ? 'Звіряю…' : report ? 'Перевірити ще раз' : 'Перевірити чернетку'}
      </button>
    </div>
    <span className="sub">Звіряємо числа, дати, час і цитати в тексті та на картці. Збіг у тексті потребує перевірки контексту.</span>
    {error && <span role="alert" className="err">{error}</span>}
    {report && <>
      <div role="status">Доступно текстів — {available} з {report.sources.length}.
        {available > 0 && <> Потребують уваги — {sorted.filter(f=>!f.matches.length || f.alternatives.length).length} із {sorted.length}.</>}
      </div>
      <details>
        <summary style={{cursor:'pointer'}}>Які джерела перевірено</summary>
        {report.sources.map(s=><p key={s.url} className="sub">
          {/^https?:\/\//i.test(s.url) ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name} · {s.kind}
        </p>)}
      </details>
      {!available && <b>Бракує текстів для звірки. Відкрийте джерела вручну.</b>}
      {report.extraLinks.map(link=><div key={link} className="sub">Адреси немає у списку джерел · {link}</div>)}
      {!sorted.length && <span className="sub">Чисел, дат, часу й цитат для порівняння не знайдено.</span>}
      {report.truncated && <span className="sub">Показано лише перші 40 різних фрагментів.</span>}
      {available > 0 && sorted.map((f,i)=><details key={i} style={{borderTop:'1px solid var(--line)',paddingTop:10}}>
        <summary style={{cursor:'pointer'}}><b>{f.label}</b> · {f.alternatives.length ? 'Можлива розбіжність' :
          f.matches.length ? 'Збіг у джерелах · '+f.matches.length : 'Не знайдено в доступних текстах'}</summary>
        <p className="sub">Чернетка · {f.context}</p>
        {[...f.alternatives,...f.matches].map(m=>{
          const source = report.sources[m.source];
          return <p key={m.source} className="sub">
            <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a> · {source.kind} · {m.excerpt}
          </p>;
        })}
      </details>)}
    </>}
  </section>;
}
