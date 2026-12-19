'use server';

import { list } from '@vercel/blob';
import { member } from '@/lib/access';

export async function mediaPage(cursor?:string) {
  await member();
  const page = await list({prefix:'events/', limit:24, cursor});
  return {
    photos:page.blobs.filter(b=>/\.(jpe?g|png|webp)$/i.test(b.pathname))
      .map(b=>({url:b.url,name:b.pathname.slice(7),date:b.uploadedAt.toISOString()})),
    next:page.hasMore ? page.cursor : undefined,
  };
}
