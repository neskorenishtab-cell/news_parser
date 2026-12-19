import { PGlite } from '@electric-sql/pglite';
import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateMaterials } from '../lib/migrations.ts';
import { materialHistory, relatedDrafts } from '../lib/materials.ts';
import { storeArticles, storePosts } from '../lib/archive.ts';
import { readFeed, ensureMarks } from '../lib/news-feed.ts';

const db=new PGlite();
const q=async(strings,...args)=>(await db.query(strings.reduce((s,p,i)=>s+'$'+i+p),args)).rows;
const published='2026-11-21T12:00:00.000Z';
test.before(async()=>{
  await db.exec(`CREATE TABLE drafts(id serial primary key, title text, headline text, sources jsonb,
      created_at timestamptz default now(), status text default 'draft',kind text default 'news');
    INSERT INTO drafts(title,sources) VALUES ('Перша','[{"url":"u"},{"url":"u"}]'),
      ('Друга','[{"url":"u"}]'),('Третя','[]');
    CREATE TABLE feed_articles(feed text,url text,title text,summary text,published timestamptz,primary key(feed,url));
    INSERT INTO feed_articles VALUES ('rss','u','Старий','Перший','2026-11-21T12:00:00Z');`);
  await migrateMaterials(q);
  await migrateMaterials(q);
});
test.after(()=>db.close());

test('Legacy sources are indexed once, including shared links without self-matches',async()=>{
  assert.deepEqual((await q`SELECT version FROM schema_migrations ORDER BY version`).map(x=>x.version),[1,2]);
  assert.equal((await q`SELECT * FROM draft_sources`).length,2);
  assert.deepEqual((await relatedDrafts(q,1)).map(x=>x.id),[2]);
  assert.deepEqual(await relatedDrafts(q,3),[]);
  assert.equal((await q`SELECT * FROM feed_articles`)[0].title,'Старий');
});

test('Source edits preserve prior versions per origin and ignore unchanged fetches',async()=>{
  const a={feed:'rss',url:'u',title:'Новий',summary:'Другий',published};
  await storeArticles(q,[a,{...a,feed:'other'}]);
  await storeArticles(q,[a]);
  assert.deepEqual(await materialHistory(q,'other','u'),[]);
  assert.deepEqual((await materialHistory(q,'rss','u')).map(v=>v.body),['Перший']);
  const post={url:'post',channel:'news',text:'До',date:published};
  await storePosts(q,[post]);
  await storePosts(q,[{...post,text:'Після'}]);
  assert.deepEqual((await materialHistory(q,'@news','post')).map(v=>v.body),['До']);
  await ensureMarks(q);
  const page=await readFeed(q,[{kind:'telegram',key:'@news'}],
    {tab:'all',source:'',category:'',hours:0,query:''},null,Date.parse(published));
  assert.equal(page.items[0].last_version,(await materialHistory(q,'@news','post'))[0].id);
  for (let i=0;i<12;i++) await storeArticles(q,[{...a,title:String(i)}]);
  const history=await materialHistory(q,'rss','u');
  assert.equal(history.length,10);
  assert.equal(history[0].title,'10');
});

test('Explicit links work both ways and removing a parent preserves the update',async()=>{
  await q`INSERT INTO drafts(title,sources,previous_draft_id,relation_note)
    VALUES ('Оновлення','[{"url":"different"}]',(SELECT id FROM drafts WHERE id=3 AND kind='news' FOR KEY SHARE),'Нові цифри')`;
  assert.equal((await relatedDrafts(q,3))[0].reason,'Нові цифри');
  assert.equal((await relatedDrafts(q,4))[0].id,3);
  await q`UPDATE drafts SET sources='[{"url":"u"}]' WHERE id=4`;
  assert.equal((await relatedDrafts(q,4)).length,3);
  await q`DELETE FROM drafts WHERE id=3`;
  assert.equal((await relatedDrafts(q,4)).length,2);
  await q`DELETE FROM drafts WHERE id=4`;
  assert.equal((await q`SELECT * FROM draft_sources WHERE draft_id=4`).length,0);
});

test('Failed backfill rolls back its DDL and version, then can be retried',async()=>{
  await db.exec('CREATE SCHEMA incomplete; SET search_path TO incomplete; CREATE TABLE drafts(id integer PRIMARY KEY)');
  try {
    await assert.rejects(migrateMaterials(q));
    assert.deepEqual(await q`SELECT version FROM schema_migrations`,[{version:1}]);
    assert.equal((await q`SELECT to_regclass('draft_sources') AS name`)[0].name,null);
    await db.exec('ALTER TABLE drafts ADD COLUMN sources jsonb');
    await migrateMaterials(q);
    assert.equal((await q`SELECT * FROM schema_migrations`).length,2);
  } finally {
    await db.exec('RESET search_path');
  }
});
