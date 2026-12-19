import type { sql, Status } from './db';

type Query = ReturnType<typeof sql>;
export const jobNames={morning:'Ранкове завдання',collect:'Збір RSS і Telegram',publish:'Черга Telegram'};
export type Job = keyof typeof jobNames;
export type Run = {
  job:Job; started:string; state:'running'|'ok'|'warning'|'failed'; summary:string;
};
type Result<T extends object=object> = { body:T; state:Exclude<Run['state'],'running'>; summary:string };
type Entry = Run & {attempt:number; finished:string|null};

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
  await q`CREATE TABLE IF NOT EXISTS automation_history (
    job text NOT NULL, attempt integer NOT NULL, started timestamptz NOT NULL, finished timestamptz,
    state text NOT NULL DEFAULT 'running', summary text NOT NULL DEFAULT '', PRIMARY KEY(job,attempt)
  )`;
  await q`CREATE INDEX IF NOT EXISTS automation_history_time ON automation_history(started DESC)`;
}

export async function runHistory(q:Query,job:Job|null,issues:boolean,offset=0) {
  await ensureRuns(q);
  const rows=await q`SELECT job,attempt,started,finished,state,summary FROM automation_history
    WHERE (${job}::text IS NULL OR job=${job}) AND started>=now()-interval '30 days'
    AND (NOT ${issues}::boolean OR state IN ('warning','failed')
      OR (state='running' AND started<=now()-interval '10 minutes'))
    ORDER BY started DESC,job,attempt DESC LIMIT 21 OFFSET ${offset}` as Entry[];
  return {more:rows.length>20,items:rows.slice(0,20).map(row=>({...row,
    started:new Date(row.started).toISOString(),finished:row.finished && new Date(row.finished).toISOString()}))};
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

export async function runJob<T extends object>(q:Query,job:Job,work:()=>Promise<Result<T>>) {
  await ensureRuns(q);
  // The database grants one lease per job. A late worker cannot overwrite a newer run.
  const [lease]=await q`WITH lease AS (INSERT INTO automation_runs AS r(job) VALUES (${job})
    ON CONFLICT(job) DO UPDATE SET started=now(),attempt=r.attempt+1,state='running',summary=''
    WHERE (r.state<>'running' OR r.started<=now()-interval '10 minutes')
      AND (r.job<>'morning' OR r.state NOT IN ('ok','warning')
        OR (r.started AT TIME ZONE 'Europe/Kyiv')::date < (now() AT TIME ZONE 'Europe/Kyiv')::date)
    RETURNING job,attempt,started), cleanup AS (
      DELETE FROM automation_history WHERE started<now()-interval '30 days'
    )
    INSERT INTO automation_history(job,attempt,started) SELECT job,attempt,started FROM lease
    RETURNING attempt` as {attempt:number}[];
  if (!lease) return null;
  let result:Result<T>|undefined;
  try {
    result=await work();
  } catch {
    console.error('Background job failed',job,lease.attempt);
  }
  const summary=result?.summary.slice(0,800) ?? 'Завдання перервано. Перевірте налаштування та журнали сервера.';
  await q`WITH completed AS (
    UPDATE automation_runs SET state=${result?.state ?? 'failed'},summary=${summary}
    WHERE job=${job} AND attempt=${lease.attempt} RETURNING job,attempt,state,summary
  ) UPDATE automation_history h SET state=c.state,summary=c.summary,finished=now()
    FROM completed c WHERE h.job=c.job AND h.attempt=c.attempt`;
  if (!result) throw new Error('Job failed');
  return result;
}

export async function jobResponse(run:()=>Promise<Result|null>) {
  const reply=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
  try {
    const result=await run();
    if (!result) return reply({skipped:true,reason:'running_or_completed'});
    return reply(result.body,result.state==='failed'?500:200);
  } catch {
    return reply({error:'Job failed'},500);
  }
}

export function monitored(q:Query,job:Job,work:()=>Promise<Result>) {
  return jobResponse(()=>runJob(q,job,work));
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
