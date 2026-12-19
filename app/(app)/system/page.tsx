import Link from 'next/link';
import { ensureSchema, sql } from '@/lib/db';
import { jobNames, runHistory, type Job } from '@/lib/automation';
import { queueHealth } from '@/lib/delivery';
import { kyivDateTimeLabel } from '@/lib/dates';

const labels={running:'Виконується',ok:'Успішно',warning:'Попередження',failed:'Збій'};
type Params={job?:string; issues?:string; page?:string};

export default async function SystemPage({searchParams}:{searchParams:Promise<Params>}) {
  const params=await searchParams;
  const job=params.job && Object.hasOwn(jobNames,params.job) ? params.job as Job : null;
  const issues=params.issues==='1';
  const page=/^[1-9]\d{0,5}$/.test(params.page ?? '') ? Number(params.page) : 1;
  const href=(filter:Job|null,errors:boolean,n=1)=>
    '/system?'+new URLSearchParams({job:filter ?? '',issues:errors?'1':'0',page:String(n)});
  let history,queue;
  try {
    await ensureSchema();
    [history,queue]=await Promise.all([runHistory(sql(),job,issues,(page-1)*20),queueHealth(sql())]);
  } catch {
    return <div role="alert" className="err">Не вдалося прочитати журнал і стан черги. Перевірте підключення до бази даних.</div>;
  }
  const now=Date.now();
  const stats=[
    ['Готові до відправки',queue.due],['Чекають повтору',queue.waiting],['Потребують перевірки',queue.attention],
  ] as const;
  return <>
    <div className="head-row">
      <h1 className="page-title">Стан системи</h1>
      <a className="btn sm" href={href(job,issues,page)}>Оновити</a>
    </div>
    <div className="head-row">
      <h2 className="sec">Черга Telegram</h2>
      <Link href="/drafts?s=scheduled">Заплановані пости →</Link>
    </div>
    <div className="kpis">
      {stats.map(([name,value])=><div className="kpi" key={name}><span>{name}</span><b>{value}</b></div>)}
    </div>
    {queue.attention>0 && <div role="alert" className="err">
      Перевірте відправки у <Link href="/drafts?s=attention">чернетках із помилками доставки</Link>.
    </div>}
    <div className="head-row">
      <h2 className="sec">Журнал запусків</h2>
      <Link href="/settings#channels">Перевірити джерела →</Link>
    </div>
    <div className="row">
      {([null,...Object.keys(jobNames)] as (Job|null)[]).map(key=>
        <Link key={key ?? 'all'} className={job===key?'btn sm on':'btn sm'} href={href(key,issues)}>
          {key ? jobNames[key] : 'Усі завдання'}
        </Link>)}
      <Link className={issues?'btn sm on':'btn sm'} href={href(job,!issues)}>
        {issues?'Показати всі стани':'Тільки проблеми'}
      </Link>
    </div>
    <span className="muted">Останні 30 днів · Час за Києвом · Оновлено {kyivDateTimeLabel(new Date(now).toISOString())}</span>
    <div className="box">
      {!history.items.length && <div className="list-row">Записів за цими умовами немає.</div>}
      {history.items.map(run=>{
        const start=Date.parse(run.started);
        const expired=run.state==='running' && now-start>=600000;
        const problem=expired || run.state==='failed' || run.state==='warning';
        return <div className="list-row" key={run.job+run.attempt}>
          <div style={{display:'grid',gap:5,flex:'1 1 260px'}}>
            <b>{jobNames[run.job]} · №{run.attempt}</b>
            <span className="muted">{kyivDateTimeLabel(run.started)}
              {run.finished && ' · '+((Date.parse(run.finished)-start)/1000).toFixed(1)+' с'}</span>
            {run.summary && <span>{run.summary}</span>}
          </div>
          <span className={problem?'err':'muted'}>{expired?'Завершення не підтверджено':labels[run.state]}</span>
        </div>;
      })}
    </div>
    <div className="row">
      {page>1 && <Link className="btn sm" href={href(job,issues,page-1)}>← Назад</Link>}
      <span>Сторінка {page}</span>
      {history.more && <Link className="btn sm" href={href(job,issues,page+1)}>Далі →</Link>}
    </div>
  </>;
}
