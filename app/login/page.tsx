export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; e?: string }> }) {
  const sp = await searchParams;
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <form action="/api/auth/login" method="post" className="card" style={{ width: 380, gap: 16, padding: 28 }}>
        <img src="/logo-light.png" alt="Захист Держави" width={180} height={71} />
        <h1 className="page-title" style={{ fontSize: 24 }}>Редакція новин</h1>
        <input type="hidden" name="next" value={sp.next ?? '/'} />
        <label className="field">Ваше ім'я
          <input name="name" required autoComplete="name" placeholder="Олена" />
        </label>
        <label className="field">Пароль команди
          <input name="password" type="password" required autoComplete="current-password" />
        </label>
        {sp.e ? <div className="err">Неправильний пароль</div> : null}
        <button className="btn pri" type="submit">Увійти</button>
      </form>
    </div>
  );
}
