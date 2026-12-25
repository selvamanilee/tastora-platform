import { defineConfig } from 'prisma/config';

/** For the image that migrates a server. While developing, `apps/api/prisma.config.ts` counts. */
export default defineConfig({
  schema: 'deploy.prisma',
  migrations: { path: 'migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
