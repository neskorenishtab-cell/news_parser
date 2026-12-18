import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleArticles } from '../lib/events.ts';
import { articleSimilarity } from '../lib/embeddings.ts';
import { extractCitations, readCitations } from '../lib/article.ts';

const a = {title:'У Львові відкрили центр підтримки ветеранів',summary:'',url:'https://a.ua/1',published:'2026-12-17T10:00:00Z'};
const b = {...a,title:'У Львові запрацював осередок допомоги ветеранам',url:'https://b.ua/2'};
test('local concepts match paraphrases without a model',async()=>{
  const similarity = await articleSimilarity([a,b],'',()=>assert.fail());
  assert.equal(bundleArticles([a,b],similarity).length,1);
});

test('numerical, city, time and negation differences survive high similarity',()=>{
  for (const item of [
    {...b,title:b.title+' на 100 місць'},
    {...b,title:b.title.replace('Львові','Луцьку')},
    {...b,title:b.title.replace('запрацював','не запрацював')},
    {...b,published:'2026-12-21T10:00:00Z'},
  ]) assert.equal(bundleArticles([a,item],()=>1).length,2);
});

test('one local embedding batch compares differently worded articles',async()=>{
  const other = {...b,title:'У Львові ветерани отримали новий простір для консультацій'};
  const items = [a,other];
  assert.equal(bundleArticles(items).length,2);
  let calls = 0;
  const sim = await articleSimilarity(items,'model',async(url,opts)=>{
    calls++;
    assert.equal(url,'http://127.0.0.1:11434/api/embed');
    assert.equal(JSON.parse(opts.body).input.length,2);
    assert.ok(!opts.body.includes('https://'));
    return Response.json({embeddings:[[2,0],[5,0.1]]});
  });
  assert.equal(calls,1);
  assert.equal(bundleArticles(items,sim).length,1);
});

test('invalid vectors disable semantic merging',async()=>{
  const sim = await articleSimilarity([a,b],'model',async()=>Response.json({embeddings:[[0,0],[1,1]]}));
  assert.equal(sim(a,b),0);
});

test('extract attributed links, exclude ads, related articles, private addresses and scripts',()=>{
  const html = `<article><p>Про це <a href="https://example.org/report">повідомляє відомство</a>.</p>
    <p>За даними <a href="/press">редакції</a></p>
    <p>Читайте також як повідомляє <a href="/related">сайт</a></p>
    <aside><p>Повідомляє <a href="/ad">реклама</a></p></aside>
    <p>Джерела: <a href="javascript:alert(1)">скрипт</a><a href="http://127.0.0.1">адреса</a></p></article>`;
  const found = extractCitations(html,a.url);
  assert.deepEqual(found.map(c=>c.url),['https://example.org/report','https://a.ua/press']);
  assert.match(found[0].context,/відомство/);
});

test('only the feed host is eligible for a server request',async()=>{
  assert.equal(await readCitations('https://another.invalid/a','https://example.org/feed'),null);
});

test('an explicit publisher credit outranks a previous mention of the same URL',()=>{
  const html = '<article><p>Як пише <a href="/one">видання</a></p><p>Джерело: <a href="/one">служба</a></p></article>';
  const links = extractCitations(html,a.url);
  assert.equal(links.length,1);
  assert.ok(links[0].explicit);
  assert.equal(links[0].label,'служба');
});
