import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { analytics,ensureSearchStats,estimate,recordSearch } from '../lib/analytics.ts';
import { ensureMeter,managed } from '../lib/ai-meter.ts';
import { migrateMaterials } from '../lib/migrations.ts';

const db=new PGlite();
const q=async(strings,...args)=>(await db.query(strings.reduce((s,p,i)=>s+'$'+i+p),args)).rows;
test.before(async()=>{
  await db.exec(`CREATE TABLE drafts(id serial PRIMARY KEY, sources jsonb, status text,
    created_at timestamptz, published_at timestamptz)`);
  await migrateMaterials(q);
  await ensureMeter(q);
  await ensureSearchStats(q);
});
test.after(()=>db.close());

test('Empty periods have a complete zero series including the Kyiv summer offset',async()=>{
  const report=await analytics(q,90,new Date('2024-07-04T21:05Z'));
  assert.equal(report.last,'2024-07-05');
  assert.equal(report.daily.length,90);
  assert.ok(report.daily.every(d=>d.tokens===0 && d.created===0 && d.found===0));
  assert.deepEqual(report.models,[]);
  assert.deepEqual(report.sources,[]);
});

test('Kyiv calendar boundaries separate creation and publication, preserving unique source URLs',async()=>{
  await db.exec(`INSERT INTO drafts(sources,status,created_at,published_at) VALUES
    ('[{"url":"a"}]','published','2025-01-01 21:59Z','2025-01-01 22:05Z'),
    ('[{"url":"a"}]','published','2025-01-01 22:00Z','2025-01-01 22:06Z'),
    ('[{"url":"tg"}]','draft','2025-01-02 00:05Z',NULL);
    INSERT INTO feed_articles VALUES ('rss','a','','','2025-01-01 22:00Z'),
      ('rss','b','','','2025-01-02 10:00Z'),('rss','future','','','2025-01-02 21:00Z');
    INSERT INTO telegram_posts VALUES ('tg','news','post','2025-01-02 00:01Z')`);
  const now=new Date('2025-01-02T11:00Z');
  const data=await analytics(q,1,now);
  assert.equal(data.first,'2025-01-02');
  assert.equal(data.daily[0].created,2);
  assert.equal(data.daily[0].published,2);
  assert.deepEqual(data.sources,[{origin:'rss',articles:2,used:1,published:1},{origin:'@news',articles:1,used:1,published:0}]);
  const week=await analytics(q,7,now);
  assert.equal(week.daily.length,7);
  assert.equal(week.daily[5].created,1);
  assert.equal(week.daily[0].published,0);
  await assert.rejects(analytics(q,0));
});

test('Manual and morning counts include empty searches and overlapping quality signals',async()=>{
  await recordSearch(q,'manual',[]);
  await recordSearch(q,'morning',[{review:'private reason',previousId:4,sources:[{url:'x'},{url:'y'}]}]);
  const [day]=(await analytics(q,1)).daily;
  assert.equal(day.found,1);
  assert.equal(day.searches,2);
  assert.equal(day.empty,1);
  assert.equal(day.multi,1);
  assert.equal(day.review,1);
  assert.equal(day.repeated,1);
  assert.doesNotMatch(JSON.stringify(await q`SELECT * FROM search_daily`),/private/);
});

test('Per-model reservations, failures and cache hits reconcile with historical provider totals',async()=>{
  await q`INSERT INTO ai_daily(day,provider,calls,input) VALUES ((now() AT TIME ZONE 'Europe/Kyiv')::date,'claude',3,60)`;
  const scope={provider:'claude',model:'m',task:'write'};
  const run=async usage=>{Object.assign(usage,{input:20,output:10,searches:1});return 'A';};
  await managed(q,scope,'prompt',run,5);
  await managed(q,scope,'prompt',run,5);
  await assert.rejects(managed(q,{...scope,task:'search'},'bad',async()=>{throw Error('bad');},5));
  await assert.rejects(managed(q,scope,'blocked',run,5));
  const {models,daily}=await analytics(q,1);
  assert.equal(daily[0].tokens,90);
  assert.equal(daily[0].calls,5);
  assert.equal(models.length,3);
  assert.equal(models.find(m=>!m.model).calls,3);
  const writing=models.find(m=>m.task==='write');
  assert.equal(writing.calls,1);
  assert.equal(writing.hits,1);
  assert.equal(writing.measured,1);
  const search=models.find(m=>m.task==='search');
  assert.equal(search.errors,1);
  const prices={'claude/m':[1,2,3]};
  assert.equal(estimate(writing,prices),0.00304);
  assert.equal(estimate(search,prices),null);
  assert.equal(estimate(writing,{'claude/m':[1,2]}),null);
  assert.equal(estimate(writing,{'claude/m':[-1,2,0]}),null);
  assert.equal(estimate(writing,{}),null);
  assert.equal(estimate(writing,{'claude/m':[0,0,0]}),0);
  assert.equal(estimate(models.find(m=>!m.model),prices),null);
});
