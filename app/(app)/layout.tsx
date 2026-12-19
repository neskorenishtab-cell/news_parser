import { member } from '@/lib/access';
import Nav from '@/components/Nav';
import { counts } from '@/lib/db';
import { roles } from '@/lib/auth';
import { writer } from '@/lib/writer';
import { ModeProvider } from '@/components/Mode';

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
        <span className="mode-label">{({manual:'Ручний режим · без запитів ШІ',ollama:'Локальна модель Ollama',gemini:'Gemini · можливі витрати API',claude:'Claude · можливі витрати API'})[writer()]}</span>
        <ModeProvider mode={writer()} storage={!!process.env.BLOB_READ_WRITE_TOKEN}>{children}</ModeProvider>
      </main>
    </div>
  );
}
