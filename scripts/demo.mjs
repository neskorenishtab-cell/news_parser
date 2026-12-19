import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { mkdir,writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import next from 'next';
import { downloadBatch } from '../lib/rss.ts';
import { feeds } from '../lib/feed-catalog.ts';
import { storeArticles,recordChecks } from '../lib/archive.ts';
import { migrateArchive } from '../lib/migrations.ts';

if (process.env.VERCEL) throw Error('Демо призначене лише для локального запуску.');
const hostname='127.0.0.1';
const port=Number(process.env.DEMO_PORT || 3210);
const password=randomBytes(18).toString('base64url');
Object.assign(process.env,{
  NODE_ENV:'production',AI_MODE:'manual',RSS_RANKER:'local',NEXT_TELEMETRY_DISABLED:'1',
  APP_PASSWORD:password,TEAM_USERS:'',SESSION_SECRET:randomBytes(32).toString('hex'),
  DATABASE_URL:'',CRON_SECRET:'',TELEGRAM_BOT_TOKEN:'',TELEGRAM_CHANNEL_ID:'',
  ANTHROPIC_API_KEY:'',GEMINI_API_KEY:'',BLOB_READ_WRITE_TOKEN:'',OLLAMA_EMBED_MODEL:'',
});
await mkdir('.demo',{recursive:true,mode:0o700});
const server=createServer();
await new Promise((resolve,reject)=>server.once('error',reject).listen(port,hostname,resolve));
const db=new PGlite('.demo/data');
await db.waitReady;
globalThis.newsDemoQuery=async(strings,...args)=>{
  const query=strings.reduce((sql,part,i)=>sql+'$'+i+part);
  return (await db.query(query,args)).rows;
};
const app=next({dev:false,hostname,port});
await app.prepare();
const handle=app.getRequestHandler();
const url='http://localhost:'+port;
server.on('request',(req,res)=>{
  if (req.headers.host!==('localhost:'+port) || (req.headers.origin && req.headers.origin!==url)) {
    res.writeHead(403).end();
    return;
  }
  return handle(req,res);
});
await writeFile('.demo/access.txt',[url,'Ім’я: Редактор','Пароль: '+password].join('\n'),{mode:0o600});
console.log('Локальна редакція '+url+' · вхід у .demo/access.txt');
if (process.argv.includes('--collect')) {
  const q=globalThis.newsDemoQuery;
  await migrateArchive(q);
  const selected=feeds.slice(0,3);
  const results=await downloadBatch(selected);
  const articles=results.flatMap(r=>r.articles);
  await storeArticles(q,articles);
  await recordChecks(q,results.map((r,i)=>({url:selected[i].url,checked:r.checked,count:r.failed?null:r.articles.length})));
  console.log('RSS · отримано',articles.length,'· недоступних джерел',results.filter(r=>r.failed).length);
}
async function stop() {
  server.close();
  await db.close();
  await app.close();
  process.exit(0);
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
