import type { sql, Status } from './db';

type Query = ReturnType<typeof sql>;
export type Job = 'morning' | 'collect';
export type Run = {
  job:Job; started:string; state:'running'|'ok'|'warning'|'failed'; summary:string;
};
type Result = { body:object; state:Exclude<Run['state'],'running'>; summary:string };

export function morningLimit(value:number) {
  return Number.isInteger(value) && value>=0 && value<=4 ? value : 4;
}

export function morningResult(created:number, failed:number, warnings:number, publicationErrors:number, paused:boolean) {
  const state = failed && !created ? 'failed' : failed || warnings || publicationErrors ? 'warning' : 'ok';
  const summary = [
    paused ? 'Добірку вимкнено' : created || failed ? 'Створено чернеток — '+created : 'Нових матеріалів для добірки немає',
    failed && 'Не створено чернеток — '+failed,
    warnings && 'Попереджень джерел — '+warnings,
    publicationErrors && 'Помилок публікації — '+publicationErrors,
  ].filter(Boolean).join(' · ');
  return {state,summary} as const;
}

async function ensureRuns(q:Query) {
  await q`CREATE TABLE IF NOT EXISTS automation_runs (
    job text PRIMARY KEY, attempt integer NOT NULL DEFAULT 1, started timestamptz NOT NULL DEFAULT now(),
    state text NOT NULL DEFAULT 'running', summary text NOT NULL DEFAULT ''
  )`;
}

export async function latestRuns(q:Query) {
  await ensureRuns(q);
  const rows=await q`SELECT job,started,state,summary FROM automation_runs` as Run[];
  return rows.map(row=>({...row,started:new Date(row.started).toISOString()}));
}

export function runAlert(run:Run, now=Date.now()) {
  const age=now-new Date(run.started).getTime();
  if (run.state==='running' && age>=10*60000) return 'Завдання не підтвердило завершення';
  if (age>26*3600000) return 'Останній запуск понад 26 годин тому';
  if (run.state==='failed') return 'Збій';
  if (run.state==='warning') return 'Є попередження';
  return '';
}

export async function monitored(q:Query,job:Job,work:()=>Promise<Result>) {
  const reply=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
  await ensureRuns(q);
  // The database grants one lease per job. A late worker cannot overwrite a newer run.
  const [lease]=await q`INSERT INTO automation_runs AS r(job) VALUES (${job})
    ON CONFLICT(job) DO UPDATE SET started=now(),attempt=r.attempt+1,state='running',summary=''
    WHERE (r.state<>'running' OR r.started<=now()-interval '10 minutes')
      AND (r.job<>'morning' OR r.state NOT IN ('ok','warning')
        OR (r.started AT TIME ZONE 'Europe/Kyiv')::date < (now() AT TIME ZONE 'Europe/Kyiv')::date)
    RETURNING attempt` as {attempt:number}[];
  if (!lease) return reply({skipped:true,reason:'running_or_completed'});
  let result:Result;
  try {
    result=await work();
  } catch {
    result={state:'failed',summary:'Завдання перервано. Перевірте налаштування та журнали сервера.',body:{error:'Job failed'}};
  }
  await q`UPDATE automation_runs SET state=${result.state},summary=${result.summary.slice(0,800)}
    WHERE job=${job} AND attempt=${lease.attempt}`;
  return reply(result.body,result.state==='failed'?500:200);
}

export async function reviewDecision(q:Query,id:number,revision:number,from:Status,to:Status,note='') {
  if (!['draft:review','review:approved','review:draft','scheduled:approved'].includes(from+':'+to)
    || !Number.isInteger(revision) || typeof note!=='string' || note.length>500)
    throw new Error('Перевірте статус і коментар до чернетки.');
  const rows=await q`UPDATE drafts SET status=${to},scheduled_at=NULL,updated_at=now(),
      delivery='ready',delivery_at=NULL,delivery_key=NULL,attempts=0,
      note=${to==='draft' ? note.trim() || null : null}
    WHERE id=${id} AND revision=${revision} AND status=${from}
      AND delivery NOT IN ('sending','check') AND photo_id IS NULL RETURNING id` as {id:number}[];
  if (!rows.length) throw new Error('Змінився текст або статус. Оновіть сторінку й перевірте чернетку.');
  return to;
}
