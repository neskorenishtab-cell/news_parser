import type { Member } from './auth';
import type { sql } from './db';
type Query=ReturnType<typeof sql>;

export async function ensureAudit(q:Query) {
  await q`CREATE TABLE IF NOT EXISTS team_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, happened timestamptz NOT NULL DEFAULT now(),
    actor text NOT NULL, role text NOT NULL, shared boolean NOT NULL, action text NOT NULL,
    draft_id integer, outcome text NOT NULL DEFAULT 'pending'
  )`;
  await q`CREATE TABLE IF NOT EXISTS login_limits (
    account text PRIMARY KEY, started timestamptz NOT NULL DEFAULT now(), attempts int NOT NULL
  )`;
}

export async function loginAttempt(q:Query,account:string) {
  const rows=await q`INSERT INTO login_limits AS l(account,attempts) VALUES (${account},1)
    ON CONFLICT(account) DO UPDATE SET
      started=CASE WHEN l.started<=now()-interval '5 minutes' THEN now() ELSE l.started END,
      attempts=CASE WHEN l.started<=now()-interval '5 minutes' THEN 1 ELSE l.attempts+1 END
    WHERE l.attempts<10 OR l.started<=now()-interval '5 minutes' RETURNING attempts` as unknown[];
  return rows.length>0;
}

export async function audited<T>(q:Query,member:Member,action:string,id:number|null,work:()=>Promise<T>) {
  const [entry]=await q`INSERT INTO team_audit(actor,role,shared,action,draft_id)
    VALUES (${member.name},${member.role},${member.shared},${action},${id}) RETURNING id` as {id:string}[];
  let outcome='failed';
  try {
    const value=await work();
    outcome='ok';
    return value;
  } finally {
    // A lost audit acknowledgement must not prompt a duplicate publication.
    try { await q`UPDATE team_audit SET outcome=${outcome} WHERE id=${entry.id}`; }
    catch { console.error('Audit completion unavailable',entry.id); }
  }
}

export async function recentActions(q:Query) {
  return await q`SELECT * FROM team_audit ORDER BY id DESC LIMIT 100` as {
    id:string;actor:string;role:Member['role'];shared:boolean;action:string;draft_id:number|null;
    happened:string;outcome:string;
  }[];
}
