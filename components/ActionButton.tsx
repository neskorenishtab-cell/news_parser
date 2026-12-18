'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

type R = { ok: boolean; error?: string } | void | undefined;

export default function ActionButton({ action, label, pending, className = 'btn', refresh = true }: { action: () => Promise<R>; label: string; pending?: string; className?: string; refresh?: boolean }) {
  const [busy, start] = useTransition();
  const [err, setErr] = useState('');
  const router = useRouter();
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 4 }}>
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={() =>
          start(async () => {
            setErr('');
            const r = await action();
            if (r && !r.ok) setErr(r.error ?? 'Помилка');
            else if (refresh) router.refresh();
          })
        }
      >
        {busy ? <span className="spinner" aria-hidden="true" /> : null}
        {busy ? pending ?? label : label}
      </button>
      {err ? <span className="err">{err}</span> : null}
    </span>
  );
}
