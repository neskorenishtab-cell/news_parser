import { cookies } from 'next/headers';
import Nav from '@/components/Nav';
import { counts } from '@/lib/db';
import { NAME_COOKIE } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const name = (await cookies()).get(NAME_COOKIE)?.value ?? '';
  let drafts = 0;
  let dbError = '';
  try {
    const c = await counts();
    drafts = c.drafts + c.review;
  } catch {
    dbError = 'База даних недоступна. Перевірте підключення до PostgreSQL.';
  }
  return (
    <div className="shell">
      <Nav drafts={drafts} name={decodeURIComponent(name)} />
      <main className="main">
        {dbError ? <div className="card err">{dbError}</div> : null}
        {children}
      </main>
    </div>
  );
}
