import { cronAllowed } from '@/lib/auth';
import { morningDigest } from '@/lib/morning';
import { publishQueue } from '@/lib/publish';
import { jobResponse, runJob, morningResult } from '@/lib/automation';
import { sql } from '@/lib/db';

export const maxDuration = 300;

export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response('Forbidden', { status: 403 });
  return jobResponse(()=>runJob(sql(),'morning',async()=>{
    const queue = await publishQueue().catch(() => undefined);
    const published=queue?.body.published ?? [];
    const digest = await morningDigest();
    const publicationErrors=queue===undefined ? 1 : published.filter(p=>!p.ok).length;
    return {
      ...morningResult(digest.created,digest.failed,digest.warnings,publicationErrors,digest.paused),
      body:{...digest,publicationErrors,published,queueBusy:queue===null},
    };
  }));
}
