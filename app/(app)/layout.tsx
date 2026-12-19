import { member } from '@/lib/access';
import Nav from '@/components/Nav';
import { counts } from '@/lib/db';
import { roles } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user=await member();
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
      <Nav drafts={drafts} name={user.name+' · '+(user.shared?'Спільний вхід':roles[user.role])} admin={user.role==='admin'} />
      <main className="main">
        {dbError ? <div className="card err">{dbError}</div> : null}
        {children}
      </main>
    </div>
  );
}
