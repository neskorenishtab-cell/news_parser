import { NextResponse } from 'next/server';
import { SESSION_COOKIE, lifetime, login, accounts, readSession } from '@/lib/auth';
import { ensureSchema, sql } from '@/lib/db';
import { audited, loginAttempt } from '@/lib/audit';

async function authenticate(name:string,password:string) {
  const team=accounts();
  const account=team.length ? name.trim().toLowerCase() : 'shared';
  if (team.length && !team.some(user=>user.name===account)) return null;
  if (!team.length && !process.env.DATABASE_URL) return login(name,password);
  await ensureSchema();
  const q=sql();
  if (!await loginAttempt(q,account)) return null;
  const token=await login(name,password);
  const user=readSession(token ?? undefined);
  if (!user) return null;
  await audited(q,user,'Вхід',null,async()=>{await q`DELETE FROM login_limits WHERE account=${account}`;});
  return token;
}

export async function POST(req: Request) {
  const form = await req.formData();
  const next = String(form.get('next') || '/');
  const safeNext = /^\/(?!\/)[^\\\s]*$/.test(next) ? next : '/';
  const base = new URL(req.url);
  const token=await authenticate(String(form.get('name') ?? ''),String(form.get('password') ?? '')).catch(()=>null);
  if (!token) {
    return NextResponse.redirect(new URL(`/login?e=1&next=${encodeURIComponent(safeNext)}`, base), 303);
  }
  const res = NextResponse.redirect(new URL(safeNext, base), 303);
  const opts = { httpOnly: true, sameSite: 'lax' as const, secure: base.protocol === 'https:', path: '/', maxAge:lifetime };
  res.cookies.set(SESSION_COOKIE, token, opts);
  res.cookies.delete('np_name');
  return res;
}
