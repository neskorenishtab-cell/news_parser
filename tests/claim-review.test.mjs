import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewClaims } from '../lib/claim-review.ts';
import { sourceRelations } from '../lib/source-relations.ts';
import { urlKey } from '../lib/events.ts';

const draft = 'Керівниця центру Олена Тестова відкрила виставку.';
const quote = 'Керівниця центру Олена Тестова';
const article = {body:draft,kind:'Стаття',url:'https://one.ua/a',name:'Test'};
const sources = [article];
const row = {kind:'role',claim:quote,status:'supported',reason:'Посаду наведено прямо.',evidence:[{source:0,quote}]};
const env = {GEMINI_API_KEY:'private-test-key'};
const reply = (claims,finishReason='STOP')=>Response.json({candidates:[{finishReason,content:{parts:[
  {text:JSON.stringify({claims})},
]}}]});

test('a single bounded request sends excerpts and no credentials in the prompt',async()=>{
  let payload;
  const result = await reviewClaims(draft+' '.repeat(2)+'x'.repeat(7000),
    Array.from({length:6},()=>({...article,body:draft+'x'.repeat(4000)})),env,async (_,options)=>{
      payload=options.body;
      return reply([row]);
    });
  const sent = JSON.parse(JSON.parse(payload).contents[0].parts[0].text);
  assert.equal(sent.draft.length,6000);
  assert.equal(sent.sources.length,5);
  assert.equal(sent.sources[0].body.length,3500);
  assert.doesNotMatch(payload,/private-test-key|one\.ua/);
  assert.ok(result.shortened);
  assert.deepEqual(result.claims,[row]);
});

test('reject a fabricated claim, citation, unknown source, missing evidence and truncated answer',async()=>{
  for(const patch of [
    {claim:'Вигадана теза'}, {evidence:[{source:0,quote:'Вигаданий текст джерела'}]},
    {evidence:[{source:1,quote}]}, {evidence:[]}, {status:'confirmed'}, {kind:'rumor'},
  ]) {
    await assert.rejects(reviewClaims(draft,sources,env,async()=>reply([{...row,...patch}])),/відхилено/);
  }
  await assert.rejects(reviewClaims(draft,sources,env,async()=>reply([row],'MAX_TOKENS')),/відхилено/);
});

test('unknown statements need no invented citation and preserve source IDs after filtering',async()=>{
  const other={...row,status:'unknown',evidence:[]};
  const verified={...row,evidence:[{source:1,quote}]};
  const report=await reviewClaims(draft,[{...article,body:''},article],env,async()=>reply([other,verified]));
  assert.deepEqual(report.claims,[other,verified]);
});

test('no key or evidence prevents calls and quota errors do not trigger paid retries',async()=>{
  let count=0;
  const request=async()=>{count++;return new Response(null,{status:429});};
  await assert.rejects(reviewClaims(draft,sources,{},request),/GEMINI_API_KEY/);
  await assert.rejects(reviewClaims(draft,[],env,request),/Немає/);
  assert.equal(count,0);
  await assert.rejects(reviewClaims(draft,sources,env,request),/Ліміт/);
  assert.equal(count,1);
});

test('shared reports, direct links and syndicated text are separate signals',()=>{
  const body=Array.from({length:40},(_,i)=>'слово'+i).join(' ');
  const a={...article,body,references:['https://official.gov.ua/doc?utm_medium=link']};
  const b={...article,body:body+' Додано деталі',url:'https://two.ua/b',references:[a.url,'https://official.gov.ua/doc']};
  const pairs=sourceRelations([a,b],urlKey);
  assert.equal(pairs.length,1);
  assert.equal(pairs[0].reasons.length,3);
});

test('same host and same Telegram channel count, different channels stay distinct',()=>{
  const docs=['https://one.ua/x','https://www.one.ua/y','https://t.me/alpha/1','https://t.me/s/alpha/2','https://t.me/beta/3'];
  const pairs=sourceRelations(docs.map(url=>({...article,url})),urlKey);
  assert.deepEqual(pairs.map(p=>[p.left,p.right]),[[0,1],[2,3]]);
});
