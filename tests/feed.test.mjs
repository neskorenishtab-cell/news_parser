import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrateArchive } from '../lib/migrations.ts';
import { storeArticles, storePosts } from '../lib/archive.ts';
import { ensureMarks, readFeed, markFeed } from '../lib/news-feed.ts';

const db = new PGlite();
const q = async (strings,...args) => (await db.query(strings.reduce((s,p,i)=>s+'$'+i+p),args)).rows;
const now = Date.parse('2026-12-10T12:00Z');
const date = hours => new Date(now-hours*3600000).toISOString();
const sources = [
  {key:'a',kind:'rss',category:'Львів'},
  {key:'b',kind:'rss',category:'Київ'},
  {key:'@news',kind:'telegram',category:'Telegram'}
];
const read = (filter={},cursor=null) => readFeed(q,sources,
  {tab:'all',hours:0,source:'',category:'',query:'',...filter},cursor,now);
const article = (url,feed='a',hours=2) => ({feed,url,title:'ЛЬВІВ',summary:'Анонс',published:date(hours)});
test.before(async () => {
  await migrateArchive(q);
  await ensureMarks(q);
  await storeArticles(q,[article('one'),article('one','b',5),article('two','b',25),
    article('future','a',-1),article('disabled','off')]);
  await storePosts(q,[{channel:'news',url:'three',text:'Тема\nУкраЇНА 10%',date:date(1)}]);
});
test.after(async () => db.close());

test('Active sources merge by URL and respect window, source, category and literal search',async () => {
  assert.deepEqual((await read()).items.map(i=>i.url),['three','one','two']);
  assert.equal((await read({hours:24,query:'львів'})).items.length,1);
  assert.equal((await read({category:'Київ',source:'a'})).items.length,0);
  assert.equal((await read({category:'Київ'})).items.length,2);
  assert.deepEqual((await read({query:'україна 10%'})).items.map(i=>i.title),['Тема']);
  assert.equal((await read({query:'%'})).items.length,1);
});

test('Bulk marks are reversible, idempotent and ignore missing URLs',async () => {
  assert.equal(await markFeed(q,['one','three','one','missing'],'save'),2);
  await markFeed(q,['one'],'save');
  await markFeed(q,['one','three'],'hide');
  assert.deepEqual((await read()).items.map(i=>i.url),['two']);
  assert.equal((await read({tab:'saved'})).items.length,2);
  await markFeed(q,['three'],'unsave');
  assert.equal((await read({tab:'hidden'})).items.length,2);
  await markFeed(q,['one','three'],'show');
  assert.deepEqual((await read({tab:'saved'})).items.map(i=>i.url),['one']);
  await assert.rejects(markFeed(q,Array(21).fill('one'),'hide'));
  await assert.rejects(markFeed(q,['one'],'delete'));
});

test('Cursor keeps equal timestamps stable even after inserting a newer article',async () => {
  await storeArticles(q,Array.from({length:22},(_,i)=>article('page'+i)));
  const first = await read();
  assert.equal(first.items.length,20);
  await storeArticles(q,[article('new','a',0)]);
  const second = await read({},first.next);
  assert.equal(second.next,null);
  assert.equal(second.items.length,5);
  assert.equal(new Set([...first.items,...second.items].map(i=>i.url)).size,25);
});
