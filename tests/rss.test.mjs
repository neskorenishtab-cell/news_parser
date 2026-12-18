import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, shortlist } from '../lib/rss.ts';
import { downloadBatch } from '../lib/rss.ts';
import { feeds } from '../lib/feed-catalog.ts';

test('catalog URLs are distinct HTTPS endpoints with a category', () => {
  assert.equal(new Set(feeds.map(f => f.url)).size, feeds.length);
  assert.ok(feeds.every(f => f.category && new URL(f.url).protocol === 'https:'));
});

test('a slow or failed feed does not reorder results or exceed six simultaneous downloads', async () => {
  let running = 0, peak = 0;
  const results = await downloadBatch(feeds, async f => {
    peak = Math.max(peak, ++running);
    await new Promise(resolve => setImmediate(resolve));
    running--;
    if (f === feeds[2]) throw Error('offline');
    return [f.name];
  });
  assert.equal(peak, 6);
  assert.equal(results[2].failed,true);
  assert.equal(results.at(-1).articles[0],feeds.at(-1).name);
});

test('editorial trust breaks topical ties without displacing a better match', () => {
  const articles = ['Львів','Львів','Львів ветерани'].map((title,i) => ({ title,feed:String(i),url:String(i),summary:'',published:'2026' }));
  assert.deepEqual(shortlist(articles,'Львів ветерани',[],{'1':95,'2':0}).map(a=>a.url),['2','1','0']);
});
import { filterSources, searchWindow } from '../lib/search-period.ts';

const feed = { name: 'Видання', url: 'https://example.org/feed' };
const now = Date.parse('2026-01-01T12:00:00Z');
const url = 'https://example.org/news';
const item = (link, date = 'Thu, 01 Jan 2026 12:00:00 +0200') =>
  `<item><title>Львів</title><link>${link}</link><pubDate>${date}</pubDate><description><![CDATA[<b>Новини</b>]]></description></item>`;

test('RSS filters invalid entries and merges tracking URLs', async () => {
  const xml = `<rss version="2.0"><channel>${item(url+'?utm_source=rss#top')}${item(url)}
    ${item('javascript:bad')}${item(url+'/x', 'bad')}${item(url+'/y', '2027-01-01T00:00:00Z')}</channel></rss>`;
  assert.deepEqual(await parseFeed(xml, feed, now), [
    {feed:feed.url, url, title:'Львів', summary:'Новини', published:'2026-01-01T10:00:00.000Z'},
  ]);
});

test('Atom reads the original publication date', async () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Львів</title><link href="${url}"/>
    <published>2026-01-01T09:00:00Z</published><updated>2026-01-01T10:00:00Z</updated></entry></feed>`;
  const [a] = await parseFeed(xml, feed, now);
  assert.equal(a.published, '2026-01-01T09:00:00.000Z');
  assert.equal(a.url, url);
});

test('XML declarations with entities are rejected', async () => {
  await assert.rejects(parseFeed('<!DOCTYPE rss><rss/>', feed), /XML/);
});

test('RSS results use the stored date and source, reject unknown links', () => {
  const options = {range: searchWindow(6, now), web:false, official:false};
  const source = {name:'unknown', url, type:'rss'};
  const original = {name:feed.name, url, published:'2026-01-01T09:00:00Z'};
  assert.deepEqual(filterSources([source], [], options, []), []);
  const [hit] = filterSources([source], [], options, [original]);
  assert.equal(hit.name, feed.name);
  assert.equal(hit.publishedAt, original.published);
});

test('Prefer topic matches and exclude previously seen links', () => {
  const articles = ['Спорт','Ветеранам','Ветерани'].map((title,i) => ({title, url:url+i, summary:'', published:String(i)}));
  assert.deepEqual(shortlist(articles,'Ветерани',[url+2]).map(a=>a.title), ['Ветеранам','Спорт']);
});
