'use client';
import { useState, useTransition } from 'react';
import { useMode } from '@/components/Mode';
import { checkDraftAction, type DraftReport } from '../../../actions';

const kinds = {person:'Ім’я',role:'Посада',quote:'Цитата й авторство',fact:'Твердження'};
const statuses = {supported:'Є опора в тексті',conflict:'Можлива суперечність',unknown:'Недостатньо даних'};

export default function FactPanel({id,text}:{id:number;text:string}) {
  const [pending,start] = useTransition();
  const mode=useMode();
  const [report,setReport] = useState<DraftReport>();
  const [error,setError] = useState('');
  const check = (gemini=false) => start(async()=>{
    setError('');
    setReport(undefined);
    try {
      const result = await checkDraftAction(id,text,gemini);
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
      <button className="btn sm" type="button" disabled={pending} onClick={()=>check()}>
        {pending ? 'Звіряю…' : report ? 'Перевірити ще раз' : 'Перевірити чернетку'}
      </button>
    </div>
    <span className="sub">Звіряємо числа, дати, час і цитати в тексті та на картці. Збіг у тексті потребує перевірки контексту.</span>
    {(mode==='gemini' || mode==='claude') && <details>
      <summary style={{cursor:'pointer'}}>Змістова перевірка через Gemini</summary>
      <p className="sub">Google отримає до 6000 символів чернетки з текстом картки та до 3500 символів із кожного з п’яти джерел. Не надсилайте конфіденційні дані. Можливі витрати за тарифом API.</p>
      <button type="button" className="btn sm" disabled={pending} onClick={()=>check(true)}>Надіслати в Gemini для перевірки</button>
    </details>}
    {error && <span role="alert" className="err">{error}</span>}
    {report && <>
      {report.semanticError && <div role="alert" className="err">{report.semanticError} Локальний звіт нижче.</div>}
      {report.semantic && <section>
        <b>Змістова перевірка · Gemini</b>
        <p className="sub">Оцінка до 10 тверджень за наданими матеріалами. Висновки потребують редакторської перевірки.</p>
        {report.semantic.shortened && <p className="muted">Частину тексту скорочено через ліміт довжини.</p>}
        {!report.semantic.claims.length && <p>Модель не виділила тверджень для перевірки.</p>}
        {report.semantic.claims.map((c,i)=><details key={i} open={c.status!=='supported'} style={{padding:'8px 0',borderTop:'1px solid var(--line)'}}>
          <summary style={{cursor:'pointer'}}>{kinds[c.kind]} · <b>{statuses[c.status]}</b></summary>
          <p>{c.claim}</p><p className="sub">{c.reason}</p>
          {c.evidence.map((e,j)=>{
            const source=report.sources[e.source];
            return <p key={j} className="sub"><a href={source.url} target="_blank" rel="noreferrer">{source.name}</a> · {source.kind} · «{e.quote}»</p>;
          })}
        </details>)}
      </section>}
      {available>1 && <section>
        <b>Залежність джерел</b>
        {report.relations.map(r=><p key={r.left+'-'+r.right} className="sub">
          {report.sources[r.left].name} та {report.sources[r.right].name} · {r.reasons.join('. ')}
        </p>)}
        <p className="muted">{report.relations.length ? 'Ці матеріали можуть повторювати одне повідомлення.' :
          'Явних зв’язків не виявлено. Незалежність джерел залишається неперевіреною.'}</p>
      </section>}
      <b>Локальна звірка</b>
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
