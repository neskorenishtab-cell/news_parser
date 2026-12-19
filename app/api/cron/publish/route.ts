import { cronAllowed } from '@/lib/auth';
import { publishQueue } from '@/lib/publish';
import { jobResponse } from '@/lib/automation';

export const maxDuration = 300;

export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response('Forbidden', { status: 403 });
  return jobResponse(publishQueue);
}
