'use client';
import { upload } from '@vercel/blob/client';
import { useState } from 'react';

async function shrink(file: File, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob((b) => r(b ?? file), 'image/jpeg', 0.86));
  } catch {
    return file;
  }
}

export default function PhotoPicker({ value, onChange, max = 10 }: { value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const [busy, setBusy] = useState(0);
  const [err, setErr] = useState('');
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setErr('');
    const list = [...files].slice(0, max - value.length);
    setBusy(list.length);
    const urls: string[] = [];
    for (const f of list) {
      try {
        const blob = await shrink(f);
        const res = await upload(`events/${Date.now()}-${f.name.replace(/[^\w.-]+/g, '_').replace(/\.\w+$/, '')}.jpg`, blob, { access: 'public', handleUploadUrl: '/api/upload', contentType: 'image/jpeg' });
        urls.push(res.url);
      } catch (e) {
        setErr(`Не вдалося завантажити ${f.name}: ${(e as Error).message}`);
      }
      setBusy((n) => n - 1);
    }
    onChange([...value, ...urls]);
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8 }}>
        {value.map((u, i) => (
          <div key={u} style={{ position: 'relative' }}>
            <img src={u} alt={`Фото ${i + 1}`} style={{ display: 'block', width: '100%', aspectRatio: '1 / 1', objectFit: 'cover' }} />
            <button type="button" aria-label={`Прибрати фото ${i + 1}`} className="btn sm" style={{ position: 'absolute', top: 4, right: 4, minHeight: 28, padding: '0 8px', background: 'rgba(38,38,38,.85)' }} onClick={() => onChange(value.filter((x) => x !== u))}>×</button>
            {i === 0 ? <span style={{ position: 'absolute', left: 4, bottom: 4, fontSize: 12, background: 'rgba(38,38,38,.85)', padding: '2px 6px' }}>головне</span> : null}
          </div>
        ))}
        {value.length < max ? (
          <label style={{ aspectRatio: '1 / 1', border: '1px dashed var(--accent)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 14, cursor: 'pointer', textAlign: 'center', padding: 8 }}>
            {busy ? <span className="spinner" aria-hidden="true" /> : '+ Додати'}
            <input type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
          </label>
        ) : null}
      </div>
      {err ? <span className="err">{err}</span> : null}
    </div>
  );
}
