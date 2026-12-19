import { PGlite } from '@electric-sql/pglite';
import { evidenceRows } from '../lib/archive.ts';
import { migrateArchive } from '../lib/migrations.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { storeArticles, archivedArticles, storePosts, archivedPosts, recordChecks, feedHealth } from '../lib/archive.ts';

const db = new PGlite();
const query = async (strings, ...args) => {
  const text = strings.reduce((result, part, i) => result + '$' + i + part);
  return (await db.query(text, args)).rows;
};
const published = '2026-12-18T12:00:00.000Z';
const range = { since: Date.parse(published) - 3600000, until: Date.parse(published) };
test.after(async () => db.close());

test('fact checking works before archive creation', async()=>{
  assert.deepEqual(await evidenceRows(query,['https://example.org/news']),{articles:[],posts:[]});
});

test('a failed feed retains the last successful check, even for overlapping runs', async () => {
  const failed = '2026-12-18T12:30:00.000Z';
  await recordChecks(query, [{url:'one', checked:failed, count:null}]);
  await recordChecks(query, [{url:'one', checked:published, count:4}]);
  assert.deepEqual(await feedHealth(query), [{url:'one', checked:failed, count:null, success:published}]);
  const later = '2026-12-18T13:00:00.000Z';
  await recordChecks(query, [{url:'one', checked:later, count:0}]);
  assert.deepEqual(await feedHealth(query), [{url:'one', checked:later, count:0, success:later}]);
});

test('RSS archive retains rows across retries and outages, filters by time and selected feeds', async () => {
  await migrateArchive(query);
  const a = { feed:'one', url:'https://example.org/1', title:'Заголовок', summary:'Опис', published };
  assert.equal(await storeArticles(query, [a, {...a, feed:'two'}, {...a, url:'old', published:'2026-12-16T12:00:00Z'}]),3);
  assert.equal(await storeArticles(query,[a]),0);
  assert.equal(await storeArticles(query,[]),0);
  assert.deepEqual(await archivedArticles(query,['one'],range),[a]);
  assert.equal(await storeArticles(query,[{...a, title:'Зміни'}]),1);
  assert.equal((await archivedArticles(query,['one'],range))[0].title,'Зміни');
  assert.equal((await archivedArticles(query,['one','two'],range)).length,1);
  assert.deepEqual(await archivedArticles(query,['disabled'],range),[]);
});

test('Telegram archive updates edited posts, batches inserts, and preserves earlier results', async () => {
  await migrateArchive(query);
  const posts = Array.from({length:101}, (_,i) => ({
    channel:'news', url:'https://t.me/news/'+i, text:'Допис '+i, date:published,
  }));
  assert.equal(await storePosts(query,posts),101);
  assert.equal(await storePosts(query,posts),0);
  assert.equal(await storePosts(query,[{...posts[0],text:'Оновлено'}]),1);
  assert.equal(await storePosts(query,[]),0);
  const saved = await archivedPosts(query,['news'],range);
  assert.equal(saved.length,101);
  assert.equal(saved.find(p=>p.url===posts[0].url).text,'Оновлено');
  assert.deepEqual(await archivedPosts(query,['other'],range),[]);
  assert.deepEqual(await archivedPosts(query,['news'],{...range,until:range.until-1}),[]);
});

test('evidence query returns only the requested archive URLs', async()=>{
  const urls=['https://example.org/1','https://t.me/news/0'];
  const {articles,posts} = await evidenceRows(query,urls);
  assert.ok(articles.length && articles.every(a=>a.url===urls[0]));
  assert.equal(posts.length,1);
  assert.equal(posts[0].text,'Оновлено');
});
