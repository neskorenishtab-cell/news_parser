import { cronAllowed } from '@/lib/auth';
import { morningDigest } from '@/lib/morning';
import { publishDue } from '@/lib/publish';

export const maxDuration = 300;

export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response('Forbidden', { status: 403 });
  const published = await publishDue().catch(() => []);
  const created = await morningDigest();
  return Response.json({ created, published });
}
