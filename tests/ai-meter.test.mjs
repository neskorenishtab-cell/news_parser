import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { managed, dailyLimit, totals, meteredFetch } from '../lib/ai-meter.ts';

const db = new PGlite();
const query = async (strings,...args) => {
  const text = strings.reduce((result,part,i)=>result+'$'+i+part);
  return (await db.query(text,args)).rows;
};
test.after(async()=>db.close());
const scope = {provider:'claude',model:'test',task:'write'};

test('unconfigured, zero and invalid limits have distinct behavior',()=>{
  assert.equal(dailyLimit('claude',{}),null);
  assert.equal(dailyLimit('gemini',{GEMINI_DAILY_LIMIT:'0'}),0);
  assert.throws(()=>dailyLimit('claude',{CLAUDE_DAILY_LIMIT:'-1'}));
});

test('identical calls share one reservation and cached data cannot be mutated',async()=>{
  let count = 0;
  const run = async usage=>{
    count++;
    usage.input=100;
    usage.output=33;
    usage.searches=2;
    return {text:'a'};
  };
  const [a,b] = await Promise.all([managed(query,scope,'x',run,1),managed(query,scope,'x',run,1)]);
  a.text='b';
  assert.equal(b.text,'a');
  assert.equal((await managed(query,scope,'x',run,1)).text,'a');
  await assert.rejects(managed(query,scope,'other',run,1),/ліміт/);
  assert.equal(count,1);
  const [stats]=await totals(query);
  assert.deepEqual(stats,{provider:'claude',calls:1,errors:0,hits:2,input:100,output:33,searches:2});
});

test('concurrent unrelated calls cannot both use the last slot',async()=>{
  let count=0;
  const results=await Promise.allSettled(['a','b'].map(input=>
    managed(query,{...scope,provider:'gemini'},input,async()=>++count,1)));
  assert.equal(count,1);
  assert.equal(results.filter(r=>r.status==='rejected').length,1);
});

test('failed responses are never reused, model changes split the cache and zero blocks new calls',async()=>{
  const local={...scope,provider:'ollama'};
  await assert.rejects(managed(query,local,'bad',async()=>{throw Error('invalid');},null),/invalid/);
  assert.equal(await managed(query,local,'bad',async()=>1,null),1);
  assert.equal(await managed(query,{...local,model:'v2'},'bad',async()=>2,null),2);
  await assert.rejects(managed(query,scope,'disabled',async()=>3,0),/лімітом/);
  const stats=(await totals(query)).find(r=>r.provider==='ollama');
  assert.equal(stats.errors,1);
  assert.equal(stats.calls,3);
});

test('metadata accounting leaves the original response readable',async()=>{
  const usage={};
  const response=await meteredFetch(usage,async()=>Response.json({text:'ok',usageMetadata:{promptTokenCount:40,totalTokenCount:57}}))('https://example.org');
  assert.equal((await response.json()).text,'ok');
  assert.equal(usage.input,40);
  assert.equal(usage.output,17);
});
