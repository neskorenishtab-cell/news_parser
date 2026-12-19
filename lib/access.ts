import { cookies } from 'next/headers';
import { allowed, readSession, SESSION_COOKIE, type Role } from './auth';
import { ensureSchema, sql } from './db';
import { audited } from './audit';

export async function member(minimum:Role='author') {
  const user=readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) throw new Error('Увійдіть повторно.');
  if (!allowed(user.role,minimum)) throw new Error('Недостатньо прав для цієї дії.');
  return user;
}

export async function tracked<T>(minimum:Role,action:string,id:number|null,work:()=>Promise<T>) {
  const user=await member(minimum);
  await ensureSchema();
  return audited(sql(),user,action,id,work);
}
