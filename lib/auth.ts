export const SESSION_COOKIE = 'np_session';
export const NAME_COOKIE = 'np_name';

export async function sessionToken() {
  const secret = process.env.SESSION_SECRET || 'dev-secret';
  const pass = process.env.APP_PASSWORD || '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`np:${pass}`));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function cronAllowed(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get('authorization');
  const q = new URL(req.url).searchParams.get('secret');
  return auth === `Bearer ${secret}` || q === secret;
}
