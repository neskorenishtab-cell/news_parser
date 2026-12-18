import type { NextConfig } from 'next';

const config: NextConfig = {
  outputFileTracingIncludes: {
    '/api/card/[id]': ['./assets/fonts/**', './public/*.png'],
    '/api/drafts/[id]/publish': ['./assets/fonts/**', './public/*.png'],
    '/api/cron/publish': ['./assets/fonts/**', './public/*.png'],
  },
  images: { unoptimized: true },
};

export default config;
