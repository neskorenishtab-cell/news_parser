import test from 'node:test';
import assert from 'node:assert/strict';
import { rankRss, rankProviders } from '../lib/rss-rank.ts';

test('auto never opts into cloud ranking and only configured Ollama can back up Gemini',()=>{
  const env={GEMINI_API_KEY:'test',OLLAMA_MODEL:'local'};
  assert.deepEqual(rankProviders(env),[]);
  assert.deepEqual(rankProviders({...env,RSS_RANKER:'auto'}),['ollama']);
  assert.deepEqual(rankProviders({...env,RSS_RANKER:'gemini'}),['gemini','ollama']);
  assert.deepEqual(rankProviders({RSS_RANKER:'auto',GEMINI_API_KEY:'test'}),[]);
});
import { allowedArticle, extractArticle } from '../lib/article.ts';

const items = [{title:'Новини Львова', summary:'Ветеранам надали допомогу', url:'secret-link'}];

test('default mode uses no model', async () => {
  let calls = 0;
  const result = await rankRss(items, 'Ветерани', {}, () => { calls++; });
  assert.equal(calls, 0);
  assert.equal(result.ranks[0].id, 0);
});

test('Gemini receives only public excerpts and the topic', async () => {
  let payload;
  const result = await rankRss(items, 'Львів', {RSS_RANKER:'gemini', GEMINI_API_KEY:'secret-key'}, async (_, opts) => {
    payload = opts.body;
    return Response.json({candidates:[{content:{parts:[{text:'{"results":[{"id":0,"score":94}]}'}]}}]});
  });
  assert.doesNotMatch(payload, /secret/);
  assert.equal(result.ranks[0].score,94);
});

test('Ollama uses the local server', async () => {
  const result = await rankRss(items, 'Львів', {RSS_RANKER:'ollama', OLLAMA_MODEL:'test'}, async url => {
    assert.equal(url,'http://127.0.0.1:11434/api/generate');
    return Response.json({response:'{"results":[{"id":0,"score":83}]}'});
  });
  assert.equal(result.ranks[0].score,83);
});

test('quota and unknown IDs fall back without retry', async () => {
  for (const response of [new Response('',{status:429}), Response.json({response:'{"results":[{"id":3,"score":99}]}'})]) {
    let calls = 0;
    const result = await rankRss(items, 'Ветерани', {RSS_RANKER:'ollama', OLLAMA_MODEL:'test'}, async () => { calls++; return response; });
    assert.equal(calls,1);
    assert.equal(result.ranks[0].id,0);
    assert.match(result.mode,/за словами/);
  }
});

test('article extraction ignores unrelated text and rejects non-catalog URLs', () => {
  for (const url of ['http://zaxid.net/a','https://zaxid.net.example.org','https://localhost','https://zaxid.net:8443']) assert.equal(allowedArticle(url),false);
  assert.ok(allowedArticle('https://zaxid.net/a'));
  const text = 'Матеріал редакції. '.repeat(20).trim();
  assert.equal(extractArticle(`<article><p>${text}</p><aside><p>spam</p></aside><p>Читайте також інше</p></article>`, 'zaxid.net'),text);
});
