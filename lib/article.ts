import { load } from 'cheerio';

const selectors = new Map([
  ['armyinform.com.ua', '.single-content'],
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

function articleRoot(html: string, host: string) {
  const $ = load(html);
  $('script, style, aside, nav, footer, form, iframe, figure, .advertisement, .related, [hidden]').remove();
  const main = $(selectors.get(host) ?? '[itemprop="articleBody"], .entry-content, .post-content').first();
  const root = main.length ? main : $('article').first();
  return { $, root };
}

export function extractArticle(html: string, host: string) {
  const { $, root } = articleRoot(html,host);
  const lines = root.find('p, li:not(:has(p))').toArray()
    .map(e => $(e).text().replace(/\s+/g, ' ').trim())
    .filter(t => t && !/^(Читайте також|Реклама|Підписуйтеся|Підписуйтесь)/i.test(t));
  const body = [...new Set(lines)].join('\n');
  return body.length >= 300 ? body : '';
}

export type Citation = { url: string; label: string; context: string; explicit: boolean };

export function extractCitations(html:string, page:string) {
  const { $, root } = articleRoot(html, new URL(page).hostname);
  const citations = new Map<string,Citation>();
  for (const el of root.find('p a[href], li a[href]').toArray()) {
    const anchor = $(el);
    const context = anchor.closest('p,li').text().replace(/\s+/g,' ').trim();
    const label = anchor.text().replace(/\s+/g,' ').trim();
    if (!label || /Читайте також|Підписуй|Реклама|Нагадаємо|Дивіться також/i.test(context)) continue;
    if (!/джерел|повідом|заявив|заявила|посиланн|за даними|йдеться|зазнач|інформує|оприлюдн|свідчать|розпові|пише|згідно з/iu.test(context)) continue;
    const href = anchor.attr('href')?.trim();
    if (!href || href.startsWith('#') || !URL.canParse(href,page)) continue;
    const u = new URL(href,page);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port || !u.hostname.includes('.') ||
      /(?:^|\.)(?:localhost|local|internal)$|^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) continue;
    u.hash = '';
    if (u.href === page || u.href.length > 1800) continue;
    const start = Math.max(0, context.indexOf(label)-75);
    const explicit = /^джерел[оа]\s*[:—-]/iu.test(context) || /^джерело$/iu.test(label);
    if (!citations.get(u.href)?.explicit) {
      citations.set(u.href,{url:u.href,label:label.slice(0,90),context:context.slice(start,start+200),explicit});
    }
    if (citations.size >= 5) break;
  }
  return [...citations.values()];
}

async function fetchPage(url: string, allowed: (url:string)=>boolean) {
  const signal = AbortSignal.timeout(7000);
  for (let i = 0; i < 3 && allowed(url); i++) {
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
    return {html:Buffer.concat(chunks).toString('utf8'),url};
  }
  return '';
}

export async function readArticle(url: string) {
  const page = await fetchPage(url,allowedArticle);
  return page ? extractArticle(page.html,new URL(page.url).hostname) : '';
}

async function archivedPage(url:string, feedUrl:string) {
  const host = new URL(feedUrl).hostname;
  const page = await fetchPage(url,raw => {
    const u = new URL(raw);
    return u.protocol === 'https:' && u.hostname === host && !u.username && !u.password && !u.port;
  });
  return page || null;
}

export async function readFeedText(url:string, feedUrl:string) {
  const page = await archivedPage(url,feedUrl);
  if (!page) return null;
  return {
    text:extractArticle(page.html,new URL(page.url).hostname),
    references:extractCitations(page.html,page.url).map(c=>c.url),
  };
}

export async function readCitations(url:string, feedUrl:string) {
  const host = new URL(feedUrl).hostname;
  const page = await archivedPage(url,feedUrl);
  if (!page) return null;
  const {root} = articleRoot(page.html,host);
  if (!root.find('p').length) return null;
  return extractCitations(page.html,page.url);
}
