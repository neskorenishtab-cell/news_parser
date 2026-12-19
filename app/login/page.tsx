export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; e?: string }> }) {
  const sp = await searchParams;
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <form action="/api/auth/login" method="post" className="card" style={{ width: 380, gap: 16, padding: 28 }}>
        <img src="/logo-light.png" alt="Захист Держави" width={180} height={71} />
        <h1 className="page-title" style={{ fontSize: 24 }}>Редакція новин</h1>
        <input type="hidden" name="next" value={sp.next ?? '/'} />
        <label className="field">{process.env.TEAM_USERS?.trim()?'Логін':'Ваше ім’я'}
          <input name="name" required maxLength={40} autoComplete="username" />
        </label>
        <label className="field">Пароль
          <input name="password" type="password" required autoComplete="current-password" />
        </label>
        {sp.e ? <div className="err">Не вдалося увійти. Перевірте логін і пароль. Після 10 невдалих спроб зачекайте 5 хвилин.</div> : null}
        <button className="btn pri" type="submit">Увійти</button>
      </form>
    </div>
  );
}
