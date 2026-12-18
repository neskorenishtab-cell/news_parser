import { cronAllowed } from '@/lib/auth';
import { publishDue } from '@/lib/publish';

export const maxDuration = 300;

export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response('Forbidden', { status: 403 });
  return Response.json({ published: await publishDue() });
}
