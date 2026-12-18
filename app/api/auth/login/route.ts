import { NextResponse } from 'next/server';
import { NAME_COOKIE, SESSION_COOKIE, sessionToken } from '@/lib/auth';

export async function POST(req: Request) {
  const form = await req.formData();
  const next = String(form.get('next') || '/');
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const base = new URL(req.url);
  if (!process.env.APP_PASSWORD || form.get('password') !== process.env.APP_PASSWORD) {
    return NextResponse.redirect(new URL(`/login?e=1&next=${encodeURIComponent(safeNext)}`, base), 303);
  }
  const res = NextResponse.redirect(new URL(safeNext, base), 303);
  const opts = { httpOnly: true, sameSite: 'lax' as const, secure: base.protocol === 'https:', path: '/', maxAge: 60 * 60 * 24 * 30 };
  res.cookies.set(SESSION_COOKIE, await sessionToken(), opts);
  res.cookies.set(NAME_COOKIE, encodeURIComponent(String(form.get('name') || '').slice(0, 40)), opts);
  return res;
}
