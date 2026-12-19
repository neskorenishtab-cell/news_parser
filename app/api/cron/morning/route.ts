import { cronAllowed } from '@/lib/auth';
import { morningDigest } from '@/lib/morning';
import { publishDue } from '@/lib/publish';
import { monitored, morningResult } from '@/lib/automation';
import { sql } from '@/lib/db';

export const maxDuration = 300;

export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response('Forbidden', { status: 403 });
  return monitored(sql(),'morning',async()=>{
    const published = await publishDue().catch(() => null);
    const digest = await morningDigest();
    const publicationErrors=published?.filter(p=>!p.ok).length ?? 1;
    return {
      ...morningResult(digest.created,digest.failed,digest.warnings,publicationErrors,digest.paused),
      body:{...digest,publicationErrors,published:published ?? []},
    };
  });
}
