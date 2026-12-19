import { spawnSync } from 'node:child_process';
import { mkdir, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

function connection() {
  const env={...process.env};
  const raw=env.BACKUP_DATABASE_URL || env.DATABASE_URL;
  delete env.DATABASE_URL;
  delete env.BACKUP_DATABASE_URL;
  if (!raw) {
    if (!env.PGHOST || !env.PGDATABASE) throw Error('Вкажіть BACKUP_DATABASE_URL або PGHOST і PGDATABASE.');
    return env;
  }
  let uri;
  try { uri=new URL(raw); } catch { throw Error('Перевірте адресу PostgreSQL.'); }
  if (!['postgres:','postgresql:'].includes(uri.protocol) || !uri.hostname || !uri.username || uri.pathname.length<2)
    throw Error('Перевірте адресу PostgreSQL.');
  const params={sslmode:'PGSSLMODE',channel_binding:'PGCHANNELBINDING',sslrootcert:'PGSSLROOTCERT',options:'PGOPTIONS'};
  for (const [name,value] of uri.searchParams) {
    if (!Object.hasOwn(params,name)) throw Error('Непідтримувані параметри URL. Використайте змінні PGHOST і PGDATABASE.');
    env[params[name]]=value;
  }
  return {...env,PGHOST:uri.hostname,PGPORT:uri.port || '5432',PGUSER:decodeURIComponent(uri.username),
    PGPASSWORD:decodeURIComponent(uri.password),PGDATABASE:decodeURIComponent(uri.pathname.slice(1))};
}

async function backup() {
  const env=connection();
  const dir=resolve(process.env.BACKUP_DIR || 'backups');
  await mkdir(dir,{recursive:true,mode:0o700});
  const file=resolve(dir,'news-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID()+'.dump');
  const partial=file+'.partial';
  const run=(tool,args)=>{
    const result=spawnSync(tool,args,{env,stdio:['ignore','ignore','inherit'],windowsHide:true});
    if (result.status!==0) throw Error('Не вдалося виконати '+tool+'. Перевірте клієнт PostgreSQL та доступ до бази.');
  };
  process.umask(0o077);
  run('pg_dump',['--no-password','--format=custom','--file',partial]);
  run('pg_restore',['--list',partial]);
  await rename(partial,file);
  console.log(file);
}

backup().catch(error=>{console.error(error.message);process.exitCode=1;});
