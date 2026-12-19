import Link from 'next/link';
import { latestRuns, runAlert } from '@/lib/automation';
import { sql } from '@/lib/db';
import { kyivDateTimeLabel } from '@/lib/dates';

export default async function AutomationPanel() {
  let runs;
  try {
    runs=await latestRuns(sql());
  } catch {
    return <div role="alert" className="err">Немає доступу до журналу автоматизації. Перевірте підключення до бази даних.</div>;
  }
  return <>
    <div className="head-row">
      <h2 className="sec">Автоматизація</h2>
      <Link href="/settings#channels">Перевірити джерела</Link>
    </div>
    <div className="box">
      {(['morning','collect'] as const).map(job=>{
        const run=runs.find(r=>r.job===job);
        const alert=run && runAlert(run);
        return <div className="list-row" key={job}>
          <div style={{display:'grid',gap:6}}>
            <b>{job==='morning'?'Ранкове завдання':'Збір RSS і Telegram'}</b>
            {run ? <>
              <span className="muted">Запуск за Києвом · {kyivDateTimeLabel(run.started)}</span>
              {alert && <span className="err" role="alert">{alert}</span>}
              <span>{run.summary || 'Виконується…'}</span>
            </> : <span className="muted">Запусків ще не зафіксовано</span>}
          </div>
        </div>;
      })}
    </div>
  </>;
}
