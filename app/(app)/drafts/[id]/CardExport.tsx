'use client';

import { useState } from 'react';
import type { Format } from '@/lib/db';
import { sizes } from '@/lib/card-options';

export default function CardExport({id,format,version,disabled}:{
  id:number; format:Format; version:string; disabled:boolean;
}) {
  const [target,setTarget]=useState(format);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const download = async (kind:'png'|'jpg')=>{
    setBusy(true);
    setError(false);
    try {
      const response=await fetch(`/api/card/${id}?fmt=${target}&v=${encodeURIComponent(version)}`);
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png')) throw Error();
      let file=await response.blob();
      if (kind==='jpg') {
        const bitmap=await createImageBitmap(file);
        const canvas=document.createElement('canvas');
        canvas.width=bitmap.width;
        canvas.height=bitmap.height;
        try { canvas.getContext('2d')!.drawImage(bitmap,0,0); }
        finally { bitmap.close(); }
        file=await new Promise<Blob>((resolve,reject)=>
          canvas.toBlob(blob=>blob ? resolve(blob) : reject(), 'image/jpeg',0.94));
      }
      const link=document.createElement('a');
      link.download=`zakhyst-${id}-${target}.${kind}`;
      link.href=URL.createObjectURL(file);
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      link.click();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return <div className="row">
    <label className="field">Розмір експорту
      <select value={target} disabled={busy} onChange={e=>setTarget(e.target.value as Format)}>
        {Object.entries(sizes).map(([key,[width,height]])=>
          <option key={key} value={key}>{width} × {height} px</option>)}
      </select>
    </label>
    {(['png','jpg'] as const).map(kind=><button key={kind} type="button" className="btn sm"
      disabled={disabled || busy} onClick={()=>void download(kind)}>Завантажити {kind.toUpperCase()}</button>)}
    {busy && <span role="status">Готуємо файл…</span>}
    {error && <span className="err" role="alert">Не вдалося створити файл. Перевірте прев’ю та повторіть спробу.</span>}
  </div>;
}
