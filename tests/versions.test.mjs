import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { ensureDelivery } from '../lib/delivery.ts';
import { ensureVersions, history, saveContent } from '../lib/versions.ts';
import { parseHeadlines } from '../lib/post-tools.ts';

const db = new PGlite();
const q = async (strings,...args) => {
  const sql = strings.reduce((result,part,i)=>result+'$'+i+part);
  return (await db.query(sql,args)).rows;
};
test.before(async()=>{
  await db.exec(`CREATE TABLE drafts(id int primary key, status text, updated_at timestamptz default now(),
    headline text default 'Перший', text text not null default 'Вступ', tag text default 'Новини',
    template text default 'A', format text default 'wide', fields jsonb default '{}',
    photos jsonb default '[]', scheduled_at timestamptz default '2027-01-01T09:00:00Z');
    INSERT INTO drafts (id,status) VALUES(1,'scheduled'),(2,'draft'),(3,'published'),(4,'draft');`);
  await ensureVersions(q);
  await ensureDelivery(q);
  await ensureVersions(q);
});
test.after(async()=>db.close());

test('one atomic snapshot per content change and restoration is reversible',async()=>{
  await assert.rejects(saveContent(q,1,0,{text:'Спроба'},'Автор',true));
  const change={text:'Текст 2',headline:'Другий',photos:['a'],fields:{quote:'Цитата',accent:'#8EE3BD',scale:'90',spacing:'44'},template:'C'};
  assert.equal((await saveContent(q,1,0,change,'Автор')).revision,1);
  assert.equal((await saveContent(q,1,1,change,'Автор')).revision,1);
  const previous=await history(q,1,1);
  assert.equal(previous.length,1);
  assert.equal(previous[0].content.text,'Вступ');
  assert.equal(previous[0].editor,'Автор');
  await saveContent(q,1,1,previous[0].content,'Редактор');
  const [row]=await q`SELECT * FROM drafts WHERE id=1`;
  assert.equal(row.status,'scheduled');
  assert.equal(new Date(row.scheduled_at).toISOString(),'2027-01-01T09:00:00.000Z');
  assert.equal(row.headline,'Перший');
  assert.deepEqual(row.photos,[]);
  const [undo]=await history(q,1,2);
  assert.deepEqual(undo.content.photos,['a']);
  assert.deepEqual(undo.content.fields,change.fields);
  assert.equal(undo.content.text,'Текст 2');
});

test('two editors cannot overwrite each other from the same revision',async()=>{
  const results=await Promise.allSettled(['A','B'].map(text=>saveContent(q,2,0,{text},null)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await history(q,2,10)).length,1);
});

test('published content is immutable and failed edits leave no phantom version',async()=>{
  await assert.rejects(saveContent(q,3,0,{text:'зміна'},null));
  assert.deepEqual(await history(q,3,10),[]);
  await assert.rejects(saveContent(q,4,0,{text:null},null));
  await assert.rejects(saveContent(q,4,0,{status:'published'},null));
  await assert.rejects(saveContent(q,4,0,{template:'A1'},null));
  assert.deepEqual(await history(q,4,10),[]);
});

test('history pages are isolated, newest first, and deleted with the draft',async()=>{
  for(let i=0;i<12;i++) await saveContent(q,4,i,{text:String(i)},null);
  const page=await history(q,4,12);
  assert.equal(page.length,10);
  assert.equal(page[0].revision,11);
  assert.deepEqual((await history(q,4,page.at(-1).revision)).map(v=>v.revision),[1,0]);
  await q`DELETE FROM drafts WHERE id=4`;
  assert.deepEqual(await history(q,4,12),[]);
});

test('headlines must be five distinct nonempty options',()=>{
  const titles=['Львів','Молодь','Ветерани','Підтримка','Освіта'];
  assert.deepEqual(parseHeadlines(titles),titles);
  assert.throws(()=>parseHeadlines([...titles.slice(0,4),' львів ']));
  assert.throws(()=>parseHeadlines(['',2]));
});
