import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Draft, Format } from './db';

import { cardOptions, sizes } from './card-options';

const INK = '#262626';
const BG = '#2e2e2e';

type Font = { name: string; data: ArrayBuffer; weight: 500 | 600 | 800 | 900; style: 'normal' };
let fontCache: Font[] | null = null;
const logoCache: Record<string, string> = {};

async function fonts(): Promise<Font[]> {
  if (fontCache) return fontCache;
  const dir = path.join(process.cwd(), 'assets/fonts');
  const list: Font[] = [];
  for (const w of [500, 600, 800, 900] as const) {
    for (const sub of ['cyrillic', 'latin']) {
      const buf = await readFile(path.join(dir, `raleway-${sub}-${w}-normal.woff`));
      list.push({ name: sub === 'latin' ? 'RalewayLatin' : 'Raleway', data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, weight: w, style: 'normal' });
    }
  }
  fontCache = list;
  return list;
}

async function logo(kind: 'light' | 'mono') {
  if (!logoCache[kind]) {
    const buf = await readFile(path.join(process.cwd(), 'public', `logo-${kind}.png`));
    logoCache[kind] = `data:image/png;base64,${buf.toString('base64')}`;
  }
  return logoCache[kind];
}

function host(url?: string) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

const LOGO_RATIO = 218 / 552;

export async function renderCard(d: Draft, footer: string, formatOverride?: Format) {
  const format = formatOverride ?? d.format;
  const [W, H] = sizes[format];
  const u = (W + H) / 2000;
  const tall = H > W;
  const px = (n: number) => Math.round(n * u);
  const f = d.fields ?? {};
  const options = cardOptions(f);
  const OR = options.accent;
  const pad = px(options.spacing);
  const titlePx = (n:number) => px(n * options.scale / 100);
  const head = (d.headline || d.title || '').toUpperCase();
  const src = d.sources?.[0];
  const srcLabel = src ? `Джерело: ${host(src.url) || src.name}` : 'ГО «Захист Держави», Львів';
  const light = await logo('light');
  const mono = await logo('mono');
  const photos = (d.photos ?? []).filter(Boolean);
  const headSize = (base: number) => {
    const len = head.length;
    const k = len > 70 ? 0.72 : len > 50 ? 0.85 : 1;
    return titlePx(base * k * (tall ? 1.15 : 1));
  };

  const Logo = ({ w, kind = 'light' }: { w: number; kind?: 'light' | 'mono' }) => (
    <img src={kind === 'light' ? light : mono} width={w} height={Math.round(w * LOGO_RATIO)} />
  );
  const Tag = ({ text, dark }: { text: string; dark?: boolean }) => (
    <div style={{ display: 'flex', background: dark ? INK : OR, color: dark ? OR : INK, fontWeight: 800, fontSize: px(20), padding: `${px(10)}px ${px(18)}px`, letterSpacing: 1 }}>{text}</div>
  );
  const Footer = ({ color = OR, sub = '#bdbdbd', line = 'rgba(255,255,255,0.18)', right = srcLabel }: { color?: string; sub?: string; line?: string; right?: string }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `${Math.max(1, px(1.5))}px solid ${line}`, paddingTop: px(18), fontSize: px(20) }}>
      <span style={{ fontWeight: 600, color }}>{footer}</span>
      <span style={{ fontWeight: 500, color: sub }}>{right}</span>
    </div>
  );
  const Headline = ({ size, color = '#fff' }: { size: number; color?: string }) => (
    <div style={{ display: 'flex', gap: px(26) }}>
      <div style={{ width: px(8), background: OR, flexShrink: 0 }} />
      <div style={{ display: 'flex', fontWeight: 800, fontSize: size, lineHeight: 1.06, color }}>{head}</div>
    </div>
  );
  const Circles = () => (
    <svg width={W * 0.55} height={W * 0.55} viewBox="0 0 620 620" style={{ position: 'absolute', right: -W * 0.12, top: -W * 0.15 }}>
      <circle cx="310" cy="310" r="300" fill="none" stroke={OR} strokeOpacity="0.2" strokeWidth="3" />
      <circle cx="310" cy="310" r="210" fill="none" stroke={OR} strokeOpacity="0.2" strokeWidth="3" />
    </svg>
  );

  let body: React.ReactElement;
  const tpl = d.template === 'B' && !photos.length ? 'A' : d.template === 'F' && !photos.length ? 'A' : d.template;

  if (tpl === 'B' || tpl === 'F') {
    const grid =
      tpl === 'F' && photos.length > 1 ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', gap: 6 }}>
          <img src={photos[0]} style={{ width: photos.length > 1 ? '66%' : '100%', height: '100%', objectFit: 'cover' }} />
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: 6 }}>
            {photos.slice(1, 3).map((p) => (
              <img key={p} src={p} style={{ width: '100%', flex: 1, objectFit: 'cover' }} />
            ))}
          </div>
        </div>
      ) : (
        <img src={photos[0]} style={{ position: 'absolute', top: 0, left: 0, width: W, height: H, objectFit: 'cover' }} />
      );
    body = (
      <div style={{ display: 'flex', width: W, height: H, position: 'relative', background: '#3a3a3a', color: '#fff' }}>
        {grid}
        <div style={{ position: 'absolute', top: px(44), left: pad, right: pad, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', background: 'rgba(36,36,36,0.92)', padding: `${px(14)}px ${px(18)}px` }}>
            <Logo w={px(150)} />
          </div>
          {tpl === 'B' ? <Tag text={d.tag} /> : <div style={{ display: 'flex' }} />}
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column', gap: px(18), background: 'rgba(36,36,36,0.94)', padding: `${px(30)}px ${pad}px ${px(34)}px` }}>
          {tpl === 'F' && f.label ? <div style={{ display: 'flex', fontSize: px(20), fontWeight: 800, color: OR }}>{f.label.toUpperCase()}</div> : null}
          <Headline size={headSize(tpl === 'F' ? 46 : 54)} />
          <Footer right={tpl === 'F' && photos.length > 3 ? `+ ще ${photos.length - 3} фото в альбомі` : srcLabel} />
        </div>
      </div>
    );
  } else if (tpl === 'C') {
    const quote = f.quote || d.headline;
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: W, height: H, padding: pad, background: OR, color: INK }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Logo w={px(170)} kind="mono" />
          <Tag text="ЦИТАТА" dark />
        </div>
        <div style={{ display: 'flex', gap: px(32), alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', fontWeight: 900, fontSize: px(200), lineHeight: 0.7 }}>«</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: px(28), flex: 1 }}>
            <div style={{ display: 'flex', fontWeight: 800, fontSize: titlePx(quote.length > 140 ? 40 : 52), lineHeight: 1.15 }}>{quote}</div>
            {f.author ? <div style={{ display: 'flex', fontSize: px(22), fontWeight: 800 }}>{f.author}</div> : null}
          </div>
        </div>
        <Footer color={INK} sub={INK} line="rgba(38,38,38,0.35)" right={f.label || 'ГО «Захист Держави», Львів'} />
      </div>
    );
  } else if (tpl === 'D') {
    const [day, ...rest] = (f.date || '').split(' ');
    const rows = [f.time, f.place, f.partner].filter(Boolean) as string[];
    body = (
      <div style={{ display: 'flex', flexDirection: tall ? 'column' : 'row', width: W, height: H, background: BG, color: '#fff' }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: tall ? W : px(380), height: tall ? H * 0.42 : H, background: OR, color: INK, padding: `${pad}px ${px(48)}px` }}>
          <div style={{ display: 'flex', fontWeight: 800, fontSize: px(20) }}>{d.tag || 'АНОНС'}</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontWeight: 900, fontSize: px(day && day.length > 2 ? 110 : 190), lineHeight: 0.85 }}>{day || '—'}</div>
            <div style={{ display: 'flex', fontWeight: 900, fontSize: px(52) }}>{rest.join(' ').toUpperCase()}</div>
            {f.weekday ? <div style={{ display: 'flex', fontWeight: 600, fontSize: px(24), marginTop: px(10) }}>{f.weekday}</div> : null}
          </div>
          <Logo w={px(130)} kind="mono" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flex: 1, padding: `${pad}px ${px(72)}px` }}>
          <div style={{ display: 'flex', fontWeight: 600, fontSize: px(20), color: OR }}>{f.label || ''}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: px(36) }}>
            <div style={{ display: 'flex', fontWeight: 800, fontSize: headSize(58), lineHeight: 1.06 }}>{head}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: px(16), fontSize: px(26), fontWeight: 500 }}>
              {rows.map((r) => (
                <div key={r} style={{ display: 'flex', alignItems: 'center', gap: px(16) }}>
                  <div style={{ display: 'flex', width: px(12), height: px(12), background: OR }} />
                  <span>{r}</span>
                </div>
              ))}
            </div>
          </div>
          <Footer right="" />
        </div>
      </div>
    );
  } else if (tpl === 'G') {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: W, height: H, padding: pad, background: BG, color: '#fff' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Logo w={px(200)} />
          <Tag text="ЦИФРА ДНЯ" />
        </div>
        <div style={{ display: 'flex', flexDirection: format !== 'wide' ? 'column' : 'row', gap: px(format !== 'wide' ? 48 : 48), alignItems: format !== 'wide' ? 'flex-start' : 'flex-end' }}>
          <div style={{ display: 'flex', fontWeight: 900, fontSize: px((f.number || '').length > 4 ? 180 : 260), lineHeight: 0.8, color: OR }}>{f.number || '—'}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: px(14), maxWidth: format !== 'wide' ? W - pad * 2 : px(560) }}>
            <div style={{ display: 'flex', fontWeight: 800, fontSize: headSize(44), lineHeight: 1.08 }}>{head}</div>
            {f.subtitle ? <div style={{ display: 'flex', fontSize: px(24), lineHeight: 1.4, color: '#dcdcdc', fontWeight: 500 }}>{f.subtitle}</div> : null}
          </div>
        </div>
        <Footer />
      </div>
    );
  } else if (tpl === 'E') {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: W, height: H, padding: pad, background: BG, color: '#fff', position: 'relative' }}>
        <Circles />
        <Logo w={px(200)} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: px(22), maxWidth: tall ? W - pad * 2 : px(760) }}>
          {f.date ? (
            <div style={{ display: 'flex', gap: px(14), alignItems: 'center' }}>
              <Tag text={f.date.toUpperCase()} />
            </div>
          ) : null}
          <div style={{ display: 'flex', fontWeight: 900, fontSize: headSize(80), lineHeight: 1 }}>{head}</div>
          {f.subtitle ? <div style={{ display: 'flex', fontSize: px(26), lineHeight: 1.45, color: '#e6e6e6', fontWeight: 500 }}>{f.subtitle}</div> : null}
        </div>
        <Footer right="ГО «Захист Держави», Львів" />
      </div>
    );
  } else {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: W, height: H, padding: pad, background: BG, color: '#fff', position: 'relative' }}>
        <Circles />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: px(8) }}>
            <Logo w={px(200)} />
            <span style={{ fontWeight: 500, fontSize: px(15), color: '#cfcfcf' }}>громадська організація</span>
          </div>
          <Tag text={d.tag || 'НОВИНИ'} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: px(28) }}>
          <Headline size={headSize(64)} />
          {f.subtitle && tall ? <div style={{ display: 'flex', fontSize: px(30), lineHeight: 1.45, color: '#dcdcdc', fontWeight: 500 }}>{f.subtitle}</div> : null}
          <Footer />
        </div>
      </div>
    );
  }

  return new ImageResponse(<div style={{ display: 'flex', width: W, height: H, fontFamily: 'RalewayLatin, Raleway' }}>{body}</div>, { width: W, height: H, fonts: await fonts() });
}
