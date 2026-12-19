import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE='np_session';
export const lifetime=12*3600;
export const roles={author:'Автор',editor:'Редактор',admin:'Адміністратор'};
export type Role=keyof typeof roles;
export type Member={name:string;role:Role;shared:boolean};
type Account={name:string;role:Role;hash:string};
type Env=NodeJS.ProcessEnv;

export function allowed(role:Role,minimum:Role) {
  return role==='admin' || role===minimum || (role==='editor' && minimum==='author');
}

export function accounts(env:Env=process.env):Account[] {
  if (!env.TEAM_USERS?.trim()) return [];
  const list=JSON.parse(env.TEAM_USERS);
  if (!Array.isArray(list) || !list.some(a=>a?.role==='admin') ||
    list.some(a=>typeof a?.name!=='string' || !/^[a-z0-9._-]{2,40}$/.test(a.name) ||
      typeof a.role!=='string' || !Object.hasOwn(roles,a.role) ||
      typeof a.hash!=='string' || !/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(a.hash)) ||
    new Set(list.map(a=>a.name)).size!==list.length) throw new Error('Перевірте TEAM_USERS');
  return list;
}

export async function passwordHash(password:string,salt=randomBytes(16).toString('hex')) {
  const key=await new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,32,
    {N:131072,r:8,p:1,maxmem:192*1024*1024},(error,buf)=>error?reject(error):resolve(buf)));
  return salt+':'+key.toString('hex');
}

function equal(a:string,b:string) {
  const left=Buffer.from(a),right=Buffer.from(b);
  return left.length===right.length && timingSafeEqual(left,right);
}

function identity(name:string,env:Env) {
  if (!env.SESSION_SECRET || !name || name.length>40) return null;
  const list=accounts(env);
  const account=list.find(a=>a.name===name);
  if (!list.length && env.APP_PASSWORD) return {member:{name,role:'admin',shared:true} as Member,credential:env.APP_PASSWORD};
  if (!account) return null;
  return {member:{name,role:account.role,shared:false},credential:account.hash};
}

function sign(payload:string,account:NonNullable<ReturnType<typeof identity>>,env:Env) {
  return createHmac('sha256',env.SESSION_SECRET!).update(JSON.stringify([payload,account])).digest('base64url');
}

export async function login(name:string,password:string,env:Env=process.env,now=Date.now()) {
  name=name.trim();
  if (env.TEAM_USERS?.trim()) name=name.toLowerCase();
  if (!password || password.length>512) return null;
  const account=identity(name,env);
  if (!account) return null;
  const candidate=account.member.shared?password:await passwordHash(password,account.credential.split(':')[0]);
  if (!equal(candidate,account.credential)) return null;
  const payload=Buffer.from(JSON.stringify([name,now+lifetime*1000,randomBytes(16).toString('hex')])).toString('base64url');
  return payload+'.'+sign(payload,account,env);
}

export function readSession(token?:string,env:Env=process.env,now=Date.now()):Member|null {
  if (!token || token.length>1024) return null;
  try {
    const [payload,signature,...rest]=token.split('.');
    if (!signature || rest.length) return null;
    const [name,until]=JSON.parse(Buffer.from(payload,'base64url').toString());
    if (typeof name!=='string' || !Number.isSafeInteger(until) || until<=now) return null;
    const account=identity(name,env);
    return account && equal(signature,sign(payload,account,env)) ? account.member : null;
  } catch { return null; }
}

export function cronAllowed(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get('authorization');
  const q = new URL(req.url).searchParams.get('secret');
  return auth === `Bearer ${secret}` || q === secret;
}
