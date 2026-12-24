import { loadRootEnvFile } from '@tastora/config';
import { defineConfig } from 'prisma/config';

loadRootEnvFile();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: '../../infrastructure/database/migrations' },
  // `prisma generate` runs without a database, so a missing URL only fails commands that connect.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
