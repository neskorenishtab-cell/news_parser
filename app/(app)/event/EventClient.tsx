'use client';
import { useState, useTransition } from 'react';
import PhotoPicker from '@/components/PhotoPicker';
import { eventAction } from '../../actions';

const TYPES = ['Дискусія / круглий стіл', 'Захід для молоді', 'Нагородження', 'Підписання меморандуму', 'Флешмоб / акція', 'Зустріч з ветеранами', 'Інше'];

export default function EventClient() {
  const [photos, setPhotos] = useState<string[]>([]);
  const [type, setType] = useState(TYPES[0]);
  const [date, setDate] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [thanks, setThanks] = useState('');
  const [quote, setQuote] = useState('');
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();
  const submit = () => {
    setErr('');
    start(async () => {
      const r = await eventAction({ type, date, title, notes, thanks, quote, photos });
      if (r && !r.ok) setErr(r.error);
    });
  };
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h1 className="page-title">Пост про свою подію</h1>
        <span className="sub">Додайте назву й нотатки, щоб підготувати чернетку для редагування.</span>
      </div>
      <form style={{ maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 16 }} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="field">Фото з події · до 10, перше буде головним
          <PhotoPicker value={photos} onChange={setPhotos} />
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: '1 1 240px' }}>Що це було
            <select value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </label>
          <label className="field" style={{ flex: '1 1 180px' }}>Дата
            <input value={date} onChange={(e) => setDate(e.target.value)} placeholder="17 грудня" />
          </label>
        </div>
        <label className="field">Назва або тема
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Як зберегти сильну державу, не втративши демократію?" />
        </label>
        <label className="field">Нотатки — як є, без стилю
          <textarea rows={6} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Хто був, скільки людей, про що говорили, головна думка" />
        </label>
        <label className="field">Кому подякувати
          <input value={thanks} onChange={(e) => setThanks(e.target.value)} placeholder="Партнери, спікери, волонтери" />
        </label>
        <label className="field">Цитата (необов'язково)
          <input value={quote} onChange={(e) => setQuote(e.target.value)} placeholder="Слова спікера, які варто навести дослівно, і хто це сказав" />
        </label>
        {err ? <div className="err">{err}</div> : null}
        <button className="btn pri" type="submit" disabled={busy} style={{ minHeight: 50 }}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {busy ? 'Пишу пост' : 'Написати пост'}
        </button>
      </form>
    </>
  );
}
