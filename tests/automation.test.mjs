import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { ensureDelivery } from '../lib/delivery.ts';
import { latestRuns, monitored, runAlert, morningResult, morningLimit, reviewDecision } from '../lib/automation.ts';

const db=new PGlite();
const q=async(strings,...args)=>(await db.query(strings.reduce((sql,s,i)=>sql+'$'+i+s),args)).rows;
test.after(async()=>db.close());
const ok=async()=>({body:{created:1},summary:'Створено',state:'ok'});

test('Morning failures allow retry, success blocks duplicate runs until the next Kyiv day',async()=>{
  assert.deepEqual(await latestRuns(q),[]);
  const failed=await monitored(q,'morning',async()=>{throw Error('private data')});
  assert.equal(failed.status,500);
  assert.equal((await latestRuns(q))[0].state,'failed');
  assert.doesNotMatch(JSON.stringify(await latestRuns(q)),/private data/);
  assert.deepEqual(await (await monitored(q,'morning',ok)).json(),{created:1});
  let calls=0;
  const repeat=await monitored(q,'morning',async()=>{calls++;return ok()});
  assert.equal((await repeat.json()).skipped,true);
  assert.equal(calls,0);
  await db.exec("UPDATE automation_runs SET started=now()-interval '1 day'");
  assert.deepEqual(await (await monitored(q,'morning',ok)).json(),{created:1});
});

test('Concurrent runs skip work and an expired worker cannot overwrite a new result',async()=>{
  let skipped;
  const response=await monitored(q,'collect',async()=>{
    skipped=(await (await monitored(q,'collect',ok)).json()).skipped;
    await db.exec("UPDATE automation_runs SET started=now()-interval '11 minutes' WHERE job='collect'");
    await monitored(q,'collect',async()=>({body:{},summary:'new',state:'warning'}));
    return ok();
  });
  assert.equal(response.status,200);
  assert.equal(skipped,true);
  const row=(await latestRuns(q)).find(r=>r.job==='collect');
  assert.equal(row.summary,'new');
  assert.match(runAlert(row),/попередження/);
  assert.match(runAlert({...row,state:'running'},Date.parse(row.started)+600000),/завершення/);
  assert.match(runAlert({...row,state:'ok'},Date.parse(row.started)+27*3600000),/26/);
  assert.equal(runAlert({...row,state:'ok'}),'');
});

test('Paused, empty, partial and failed digests have distinct summaries',()=>{
  assert.deepEqual([0,1,2,3,4,5,-1,2.5,undefined].map(morningLimit),[0,1,2,3,4,4,4,4,4]);
  assert.match(morningResult(0,0,0,0,true).summary,/вимкнено/);
  assert.match(morningResult(0,0,0,0,false).summary,/немає/);
  assert.equal(morningResult(0,2,0,0,false).state,'failed');
  assert.equal(morningResult(1,1,0,0,false).state,'warning');
  assert.equal(morningResult(1,0,1,0,false).state,'warning');
  assert.equal(morningResult(0,0,0,1,true).state,'warning');
});

test('Approval checks both content revision and status, feedback lasts until resubmission',async()=>{
  await db.exec(`CREATE TABLE drafts(id int primary key,revision int,status text,note text,scheduled_at timestamptz,updated_at timestamptz);
    INSERT INTO drafts(id,revision,status) VALUES(1,2,'review'),(2,1,'published')`);
  await ensureDelivery(q);
  await assert.rejects(reviewDecision(q,1,1,'review','approved'));
  await assert.rejects(reviewDecision(q,2,1,'published','draft'));
  await assert.rejects(reviewDecision(q,1,2,'review','draft','x'.repeat(501)));
  assert.equal(await reviewDecision(q,1,2,'review','draft',' Перевірити дату '),'draft');
  assert.equal((await q`SELECT note FROM drafts WHERE id=1`)[0].note,'Перевірити дату');
  await assert.rejects(reviewDecision(q,1,2,'review','approved'));
  await reviewDecision(q,1,2,'draft','review');
  assert.equal((await q`SELECT note FROM drafts WHERE id=1`)[0].note,null);
  assert.equal(await reviewDecision(q,1,2,'review','approved'),'approved');
});
