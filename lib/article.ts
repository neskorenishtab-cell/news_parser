import { load } from 'cheerio';

const selectors = new Map([
  ['zaxid.net', '.article_wrap_main_content'],
  ['www.ukrinform.ua', '.newsText'],
  ['www.pravda.com.ua', '.post_text, .post__text, .article_content'],
  ['portal.lviv.ua', '.entry-content, .post-content'],
]);

export function allowedArticle(raw: string) {
  if (!URL.canParse(raw)) return false;
  const u = new URL(raw);
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && selectors.has(u.hostname);
}

export function extractArticle(html: string, host: string) {
  const $ = load(html);
  $('script, style, aside, nav, footer, form, iframe, figure, .advertisement, .related, [hidden]').remove();
  const main = $(selectors.get(host) ?? 'article').first();
  const root = main.length ? main : $('article').first();
  const lines = root.find('p, li:not(:has(p))').toArray()
    .map(e => $(e).text().replace(/\s+/g, ' ').trim())
    .filter(t => t && !/^(Читайте також|Реклама|Підписуйтеся|Підписуйтесь)/i.test(t));
  const body = [...new Set(lines)].join('\n');
  return body.length >= 300 ? body : '';
}

export async function readArticle(url: string) {
  const signal = AbortSignal.timeout(7000);
  for (let i = 0; i < 3 && allowedArticle(url); i++) {
    const res = await fetch(url, { redirect: 'manual', signal, cache: 'no-store' });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      url = new URL(location, url).href;
      continue;
    }
    if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/html')) return '';
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 3000000) {
        await reader.cancel();
        return '';
      }
      chunks.push(value);
    }
    return extractArticle(Buffer.concat(chunks).toString('utf8'), new URL(url).hostname);
  }
  return '';
}
